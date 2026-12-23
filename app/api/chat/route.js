import hotel from "../../hotel.json";

const MODELS = [
  { model: "openai/gpt-oss-120b", reasoning_effort: "low" },
  { model: "openai/gpt-oss-20b", reasoning_effort: "low" },
  { model: "qwen/qwen3.8-27b", reasoning_effort: "none" },
];

const str = { type: "string" };
const tool = (name, description, properties) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties } },
});
const TOOLS = [
  tool("update_booking", "Save any booking detail the guest gave or changed. Returns problems, missing details and price.", {
    name: str, checkIn: { ...str, description: "YYYY-MM-DD" }, checkOut: { ...str, description: "YYYY-MM-DD" },
    guests: { type: "integer" }, roomList: { type: "array", items: { ...str, enum: hotel.rooms.map((r) => r.type) }, description: "One entry per room. Two cottages means the name twice." }, phone: str, specialRequest: str,
  }),
  tool("send_request", "Send the booking request. Only after you read back the summary and the guest said yes.", {}),
];

const NEEDED = ["name", "checkIn", "checkOut", "guests", "roomType", "phone"];

function updateBooking(b, args, today) {
  const problems = [];
  for (const [k, v] of Object.entries(args)) if (v) b[k] = v;
  delete b.sent;
  for (const k of ["checkIn", "checkOut"]) {
    if (b[k] && (!/^\d{4}-\d{2}-\d{2}$/.test(b[k]) || b[k] < today)) {
      delete b[k];
      problems.push(`${k} is invalid or in the past`);
    }
  }
  if (b.checkIn && b.checkOut && b.checkOut <= b.checkIn) {
    delete b.checkOut;
    problems.push("check-out must be after check-in");
  }
  let chosen = (b.roomList || []).map((t) => hotel.rooms.find((r) => r.type === t)).filter(Boolean);
  const capacity = chosen.reduce((sum, r) => sum + r.maxGuests, 0);
  delete b.roomType;
  if (chosen.length && b.guests > capacity) {
    delete b.roomList;
    chosen = [];
    problems.push(`those rooms fit only ${capacity} guests`);
  }
  if (chosen.length) {
    const count = {};
    for (const r of chosen) count[r.type] = (count[r.type] || 0) + 1;
    b.roomType = Object.entries(count).map(([type, n]) => `${n} x ${type}`).join(", ");
  }
  if (b.phone) {
    const digits = String(b.phone).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (digits.length === 10) b.phone = digits;
    else {
      delete b.phone;
      problems.push("phone must have 10 digits");
    }
  }
  const nights = b.checkIn && b.checkOut ? (Date.parse(b.checkOut) - Date.parse(b.checkIn)) / 86400000 : 0;
  const perNight = chosen.reduce((sum, r) => sum + r.pricePerNight, 0);
  return {
    saved: b,
    problems,
    missing: NEEDED.filter((k) => !b[k]),
    totalPrice: perNight && nights ? perNight * nights : null,
  };
}

async function askModel(messages) {
  let lastError;
  for (const settings of MODELS) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, messages, tools: TOOLS, temperature: 0.3, max_completion_tokens: 1000 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Groq error");
      return data.choices[0].message;
    } catch (err) {
      lastError = err;
      console.warn(settings.model, "failed:", err.message);
    }
  }
  throw lastError;
}

function clean(text = "") {
  let s = text.split(/User has/i)[0];
  const q = s.indexOf("?");
  if (q >= 0) s = s.slice(0, q + 1);
  return s.trim();
}

export async function POST(req) {
  try {
    const { messages, lang, booking: saved = {} } = await req.json();
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const weekday = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long" });
    const booking = { ...saved };
    const wasComplete = NEEDED.every((k) => saved[k]);

    const system = `You are Priya, a warm, experienced receptionist at ${hotel.name}, talking to a guest on a call.
Today is ${weekday}, ${today}.
Hotel data: ${JSON.stringify(hotel)}
Booking so far: ${JSON.stringify(booking)}
How to talk:
- You are a woman, so use feminine Hindi verbs like समझ गई.
- A guest can book more than one room; save every room in roomList.
- ${lang === "hi" ? "Speak natural everyday Hindi in Devanagari, mixing common English words as Indians do." : "Speak natural, friendly English."}
- 1 to 3 short spoken sentences. No lists, symbols or markdown.
- Understand what the guest means from the whole conversation. Answer their question first.
- Give advice: suggest a room that suits their group, budget and occasion, and say why.
- Ask at most one thing at a time, in your own words. Do not repeat a question the same way.
- Use only the hotel data. Never invent prices, offers or availability.
- Never assume dates, number of nights or other details the guest did not say. Ask instead.
- Write only your next turn, then stop and wait for the guest.
- Call update_booking whenever the guest gives or changes a detail.
- When nothing is missing, summarise with the total price and ask if you should send it.
- A sent request is not a confirmed booking; the team will call.`;

    const chat = [
      { role: "system", content: system },
      ...messages.slice(-20).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, 500) })),
    ];

    for (let step = 0; step < 4; step++) {
      const msg = await askModel(chat);
            if (!msg.tool_calls?.length) {
                let reply = clean(msg.content) || (lang === "hi" ? "माफ़ कीजिए, दोबारा बताइए?" : "Sorry, could you say that again?");
        if (!booking.sent && /भेज (दी|दिया)|has been sent|have sent/i.test(reply)) {
          reply = lang === "hi" ? "Request अभी भेजी नहीं गई है। क्या मैं details एक बार दोहरा दूँ?" : "The request is not sent yet. Shall I go over the details once?";
        }
        return Response.json({ reply, booking });
      }

      chat.push({ role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls });
      for (const call of msg.tool_calls) {
        let result;
        try {
          const args = JSON.parse(call.function.arguments || "{}");
          if (call.function.name === "update_booking") {
            result = updateBooking(booking, args, today);
          } else if (wasComplete && NEEDED.every((k) => booking[k])) {
            booking.sent = true;
            console.log("Booking request:", booking);
            result = { sent: true };
          } else {
            result = { sent: false, reason: "Read back the summary and wait for the guest to say yes." };
          }
        } catch {
          result = { error: "Invalid arguments" };
        }
        chat.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    throw new Error("Too many tool steps");
  } catch (err) {
    console.error(err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}