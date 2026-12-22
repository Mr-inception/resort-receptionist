import hotel from "../../hotel.json";

const ORDER = ["name", "checkIn", "checkOut", "guests", "roomType", "phone"];
const rooms = hotel.rooms.map((r) => r.type);

const QUESTIONS = {
  name: ["May I have your name?", "आपका नाम क्या है?"],
  checkIn: ["Which date will you check in?", "आप किस date को check-in करेंगे?"],
  checkOut: ["Which date will you check out?", "आप किस date को check-out करेंगे?"],
  guests: ["How many guests will stay?", "कितने guests रहेंगे?"],
  roomType: [`Which room would you like: ${rooms.join(", ")}?`, `कौन सा room चाहिए: ${rooms.join(", ")}?`],
  phone: ["Please tell me your 10 digit mobile number.", "अपना 10 digit mobile number बताइए।"],
};

const addDays = (date, n) => {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function validate(b, say, today) {
  const largest = Math.max(...hotel.rooms.map((r) => r.maxGuests));
  if (b.guests > largest) {
    delete b.guests;
    return say(`One room fits at most ${largest} guests. How many will stay in this room?`,
               `एक room में ज़्यादा से ज़्यादा ${largest} guests रह सकते हैं। इस room में कितने रहेंगे?`);
  }
  const room = hotel.rooms.find((r) => r.type === b.roomType);
  if (room && b.guests > room.maxGuests) {
    delete b.roomType;
    const fits = hotel.rooms.filter((r) => r.maxGuests >= b.guests).map((r) => r.type);
    return say(`${room.type} allows only ${room.maxGuests} guests. You can choose ${fits.join(" or ")}.`,
               `${room.type} में सिर्फ ${room.maxGuests} guests रह सकते हैं। आप ${fits.join(" या ")} ले सकते हैं।`);
  }
  if (b.checkIn && b.checkIn < today) {
    delete b.checkIn;
    delete b.checkOut;
    return say("That date has passed. Which date will you check in?", "वो date निकल चुकी है। किस date को check-in करेंगे?");
  }
  if (b.checkIn && b.checkOut && b.checkOut <= b.checkIn) {
    delete b.checkOut;
    return say("Check-out must be after check-in. Which date will you check out?", "Check-out, check-in के बाद होना चाहिए। किस date को check-out करेंगे?");
  }
  if (b.phone) {
    const digits = String(b.phone).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (digits.length !== 10) {
      delete b.phone;
      return say("Please tell me a 10 digit mobile number.", "कृपया 10 digit का mobile number बताइए।");
    }
    b.phone = digits;
  }
  return null;
}

const MODELS = [
  { model: "openai/gpt-oss-20b", reasoning_effort: "low" },
  { model: "openai/gpt-oss-120b", reasoning_effort: "low" },
  { model: "qwen/qwen3.8-27b", reasoning_effort: "none" },
];

async function extract(system, user) {
  let lastError;
  for (const settings of MODELS) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...settings,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          temperature: 0,
          max_completion_tokens: 1500,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Groq error");
      const raw = data.choices[0].message.content;
      return JSON.parse(raw.slice(raw.indexOf("{"), raw.indexOf("}") + 1));
    } catch (err) {
      lastError = err;
      console.warn(settings.model, "failed:", err.message);
    }
  }
  throw lastError;
}

export async function POST(req) {
  try {
    const { messages, lang, booking: saved = {} } = await req.json();
    const say = (en, hi) => (lang === "hi" ? hi : en);
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const last = String(messages.at(-1).content).slice(0, 500);
    const asked = messages.at(-2)?.content || "";
    const wasComplete = ORDER.every((k) => saved[k]);

    const system = `You extract hotel booking details from the guest's latest message.
Hotel data: ${JSON.stringify(hotel)}
Dates: today (आज) ${today}, tomorrow (कल) ${addDays(today, 1)}, day after (परसों) ${addDays(today, 2)}.
Return one flat JSON object, no nesting, with only the keys that apply:
name, checkIn (YYYY-MM-DD), checkOut (YYYY-MM-DD), nights (number, if they say how many days they stay), guests (number), roomType (exactly one of: ${rooms.join(", ")}), phone (digits), specialRequest (requested times or other needs),
confirmed (true only if the receptionist asked to confirm and the guest agreed),
answer (only if the guest asked a question: a one sentence answer from hotel data, in ${say("English", "simple Hindi in Devanagari")}).`;

    const out = await extract(system, `Receptionist asked: ${asked}\nGuest said: ${last}`);
    if (!out) {
      return Response.json({ reply: say("Sorry, please say that again.", "माफ़ कीजिए, दोबारा बोलिए।"), booking: saved });
    }

    const b = { ...saved };
    const mayChangeName = !saved.name || /नाम|naam|name/i.test(last);
    if (out.name && mayChangeName && !String(out.name).includes(hotel.name)) b.name = String(out.name);
    if (out.phone) b.phone = String(out.phone);
    const hasTime = /\d{1,2}(:\d{2})?\s*(बजे|baje|am|pm)/i.test(last);
    const field = /check-?out/i.test(asked) ? "Check-out" : /check-?in/i.test(asked) ? "Check-in" : "";
    const extra = hasTime && field ? `${field}: ${last}` : String(out.specialRequest || "");
    if (extra && !b.specialRequest?.includes(extra)) {
      b.specialRequest = [b.specialRequest, extra].filter(Boolean).join(", ");
    }
    for (const key of ["checkIn", "checkOut"]) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(out[key])) b[key] = out[key];
    }
    if (Number(out.guests) > 0) b.guests = Number(out.guests);
    if (rooms.includes(out.roomType)) b.roomType = out.roomType;
    if (b.checkIn && Number(out.nights) > 0 && Number(out.nights) <= 30) b.checkOut = addDays(b.checkIn, Number(out.nights));

    let reply = validate(b, say, today);
    if (!reply) {
      const missing = ORDER.find((k) => !b[k]);
      if (missing) {
        reply = say(...QUESTIONS[missing]);
      } else if (wasComplete && out.confirmed === true) {
        reply = say("Your booking request is received. Our team will call you.", "आपकी booking request मिल गई है। हमारी team आपको call करेगी।");
      } else {
        reply = say(
          `${b.name}, ${b.roomType} for ${b.guests} guests, ${b.checkIn} to ${b.checkOut}, phone ${b.phone}. Should I send this request?`,
          `${b.name}, ${b.guests} guests के लिए ${b.roomType}, ${b.checkIn} से ${b.checkOut} तक, phone ${b.phone}। क्या मैं request भेज दूँ?`
        );
      }
      if (out.answer) reply = `${out.answer} ${reply}`;
    }
    return Response.json({ reply, booking: b });
  } catch (err) {
    console.error(err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}