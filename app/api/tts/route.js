export async function POST(req) {
  try {
    const { text, lang } = await req.json();
    const res = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: {
        "api-subscription-key": process.env.SARVAM_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: String(text).slice(0, 500),
        language_code: lang === "hi" ? "hi-IN" : "en-IN",
        model: "bulbul:v4-flash",
        speaker: lang === "hi" ? "aparna_hi_customer" : "simran_en_customer",
        output_audio_codec: "mp3",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || "Sarvam error");
    return Response.json({ audio: data.audios[0] });
  } catch (err) {
    console.error(err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}