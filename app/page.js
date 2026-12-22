"use client";
import { useEffect, useRef, useState } from "react";

const LABELS = {
  name: "Name", checkIn: "Check-in", checkOut: "Check-out", guests: "Guests",
  roomType: "Room", phone: "Phone", specialRequest: "Special request",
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

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

  function speak(line) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(line);
    u.lang = lang === "hi" ? "hi-IN" : "en-IN";
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === u.lang);
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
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
      setMessages([...next, { role: "assistant", content: "Sorry, something went wrong. Please try again." }]);
    } finally {
      clearTimeout(timer);
    }
    setBusy(false);
  }

  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return alert("Please use Google Chrome.");
    window.speechSynthesis.cancel();
    const rec = new SR();
    mic.current = rec;
    rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
    rec.onresult = (e) => send(e.results[0][0].transcript);
    rec.onerror = (e) => alert("Mic error: " + e.error);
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
        <p style={{ marginBottom: 12 }}>AI receptionist, Rishikesh</p>

        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ padding: 10, borderRadius: 8 }}>
            <option value="hi">हिन्दी</option>
            <option value="en">English</option>
          </select>
          <button onClick={listen} disabled={busy || listening} style={button}>
            {listening ? "Listening..." : "🎤 Speak"}
          </button>
          <button onClick={reset} style={{ ...button, background: "#6b7280" }}>New call</button>
        </div>

        <div style={{ ...card, height: 360, overflowY: "auto" }}>
          {messages.length === 0 && <p>Speak दबाइए या अपना सवाल type कीजिए।</p>}
          {messages.map((m, i) => (
            <div key={i} style={{ textAlign: m.role === "user" ? "right" : "left", margin: "8px 0" }}>
              <span style={{ display: "inline-block", maxWidth: "80%", padding: "8px 12px", borderRadius: 12, textAlign: "left", background: m.role === "user" ? "#dcfce7" : "#eef2f7" }}>
                {m.content}
              </span>
            </div>
          ))}
          {busy && <p>Typing...</p>}
          <div ref={end} />
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send(text)}
            placeholder="Type your question"
            style={{ flex: 1, padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", color: "#14201a" }}
          />
          <button onClick={() => send(text)} style={button}>Send</button>
        </div>

        {Object.values(booking).some(Boolean) && (
          <div style={card}>
            <h3>Booking request</h3>
            {Object.entries(LABELS).map(([k, label]) => (
              <p key={k}><b>{label}:</b> {booking[k] || "-"}</p>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}