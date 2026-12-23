"use client";
import { useEffect, useRef, useState } from "react";

const UI = {
  en: {
    subtitle: "AI receptionist, Rishikesh",
    speak: "🎤 Speak", listening: "Listening...", newCall: "New call", send: "Send",
    empty: "Press Speak or type your question.", placeholder: "Type your question",
    typing: "Typing...", error: "Sorry, something went wrong. Please try again.",
    title: "Booking request", chrome: "Please use Google Chrome.", mic: "Mic error: ",
    labels: { name: "Name", checkIn: "Check-in", checkOut: "Check-out", guests: "Guests", roomType: "Room", phone: "Phone", specialRequest: "Special request" },
  },
  hi: {
    subtitle: "AI रिसेप्शनिस्ट, ऋषिकेश",
    speak: "🎤 बोलिए", listening: "सुन रही हूँ...", newCall: "नई call", send: "भेजें",
    empty: "बोलिए दबाइए या अपना सवाल type कीजिए।", placeholder: "अपना सवाल लिखिए",
    typing: "लिख रही हूँ...", error: "माफ़ कीजिए, कुछ गड़बड़ हुई। दोबारा कोशिश कीजिए।",
    title: "Booking request", chrome: "कृपया Google Chrome इस्तेमाल करें।", mic: "Mic error: ",
    labels: { name: "नाम", checkIn: "Check-in", checkOut: "Check-out", guests: "Guests", roomType: "Room", phone: "Phone", specialRequest: "खास अनुरोध" },
  },
};

export default function Home() {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [booking, setBooking] = useState({});
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState("hi");
  const end = useRef(null);
  const call = useRef(null);
  const mic = useRef(null);
  const t = UI[lang];

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

    const player = useRef(null);
  const turn = useRef(0);

  function stopVoice() {
    turn.current++;
    player.current?.pause();
    window.speechSynthesis.cancel();
  }

  async function speak(line) {
    stopVoice();
    const id = turn.current;
    try {
      const res = await fetch("/api/tts", { method: "POST", body: JSON.stringify({ text: line, lang }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (id !== turn.current) return;
      player.current = new Audio("data:audio/mpeg;base64," + data.audio);
      await player.current.play();
    } catch (err) {
      console.warn(err);
      if (id !== turn.current) return;
      const u = new SpeechSynthesisUtterance(line);
      u.lang = lang === "hi" ? "hi-IN" : "en-IN";
      window.speechSynthesis.speak(u);
    }
  }

  async function send(input) {
    if (!input.trim() || busy) return;
    const next = [...messages, { role: "user", content: input }];
    setMessages(next);
    setText("");
    setBusy(true);
    const controller = new AbortController();
    call.current = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        body: JSON.stringify({ messages: next, lang, booking }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (call.current !== controller) return;
      if (!res.ok) throw new Error(data.error);
      setMessages([...next, { role: "assistant", content: data.reply }]);
      setBooking(data.booking || {});
      speak(data.reply);
    } catch (err) {
      if (call.current !== controller) return;
      console.warn(err);
      setMessages([...next, { role: "assistant", content: t.error }]);
    } finally {
      clearTimeout(timer);
    }
    setBusy(false);
  }

  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return alert(t.chrome);
    window.speechSynthesis.cancel();
    const rec = new SR();
    mic.current = rec;
    rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
    rec.onresult = (e) => send(e.results[0][0].transcript);
    rec.onerror = (e) => e.error !== "aborted" && alert(t.mic + e.error);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  function reset() {
    call.current?.abort();
    call.current = null;
    mic.current?.abort();
    window.speechSynthesis.cancel();
    setMessages([]);
    setBooking({});
    setText("");
    setBusy(false);
    setListening(false);
  }

  const button = { padding: "10px 16px", border: 0, borderRadius: 8, background: "#166534", color: "#fff", cursor: "pointer" };
  const card = { background: "#fff", borderRadius: 12, padding: 16, marginBottom: 12 };

  return (
    <div style={{ minHeight: "100vh", background: "#f0f4f1", color: "#14201a", padding: 16 }}>
      <main style={{ maxWidth: 640, margin: "0 auto" }}>
        <h1 style={{ marginBottom: 4 }}>Green Valley Resort</h1>
        <p style={{ marginBottom: 12 }}>{t.subtitle}</p>

        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <select value={lang} onChange={(e) => { reset(); setLang(e.target.value); }} style={{ padding: 10, borderRadius: 8 }}>
            <option value="hi">हिन्दी</option>
            <option value="en">English</option>
          </select>
          <button onClick={listen} disabled={busy || listening} style={button}>
            {listening ? t.listening : t.speak}
          </button>
          <button onClick={reset} style={{ ...button, background: "#6b7280" }}>{t.newCall}</button>
        </div>

        <div style={{ ...card, height: 360, overflowY: "auto" }}>
          {messages.length === 0 && <p>{t.empty}</p>}
          {messages.map((m, i) => (
            <div key={i} style={{ textAlign: m.role === "user" ? "right" : "left", margin: "8px 0" }}>
              <span style={{ display: "inline-block", maxWidth: "80%", padding: "8px 12px", borderRadius: 12, textAlign: "left", background: m.role === "user" ? "#dcfce7" : "#eef2f7" }}>
                {m.content}
              </span>
            </div>
          ))}
          {busy && <p>{t.typing}</p>}
          <div ref={end} />
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send(text)}
            placeholder={t.placeholder}
            style={{ flex: 1, minWidth: 0, padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", color: "#14201a" }}
          />
          <button onClick={() => send(text)} style={button}>{t.send}</button>
        </div>

        {Object.values(booking).some(Boolean) && (
          <div style={card}>
            <h3>{t.title}</h3>
            {Object.entries(t.labels).map(([k, label]) => (
              <p key={k}><b>{label}:</b> {booking[k] || "-"}</p>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}