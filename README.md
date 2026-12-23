# AI Voice Receptionist for Hotels and Resorts

A voice agent that acts as the receptionist of a sample resort. A guest can talk to it in Hindi or English, ask about rooms, get a suggestion and a price, and place a booking request.

**Live demo:** https://resort-receptionist.vercel.app/ (use Google Chrome and allow the mic)

## Features

- Voice and text conversation in Hindi and English
- Understands context, including changes made mid-conversation
- Suggests rooms based on group size and calculates the total price
- Supports more than one room in a request
- Checks dates, room capacity and phone number in code
- Shows the booking details live on screen
- Sends a request only after the guest agrees

## How it works

```
Guest voice
  -> Chrome Web Speech API (speech to text)
  -> /api/chat: LLM on Groq with tool calling
  -> /api/tts: Sarvam AI (text to speech)
  -> Spoken reply
```

The LLM drives the conversation and can call two tools:

| Tool | What it does |
| --- | --- |
| `update_booking` | Saves details, validates them and returns missing fields and price |
| `send_request` | Marks the request as sent once all details are complete and the guest has agreed |

If one Groq model fails or hits its limit, the app tries the next one.

## Tech stack

- Next.js (App Router) and React
- Groq API: `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`
- Sarvam AI: `bulbul:v4-flash`
- Vercel

## Run locally

Requires Node.js 20.9 or later.

```bash
git clone https://github.com/Mr-inception/resort-receptionist.git
cd resort-receptionist
npm install
```

Create `.env.local`:

```
GROQ_API_KEY=your_groq_key
SARVAM_API_KEY=your_sarvam_key
```

```bash
npm run dev
```

Open http://localhost:3000.

## Project structure

```
app/
  api/chat/route.js   Conversation, tools and validation
  api/tts/route.js    Text to speech
  hotel.json          Resort data: rooms, prices, amenities, policies
  page.js             Voice and chat UI
```

To use it for another property, edit `app/hotel.json`. The resort name shown in `page.js` and `layout.js` also needs to be changed.

## Limitations

This is a prototype.

- Resort data is sample data.
- There is no live room availability check.
- Booking requests are only logged on the server, not saved to a database.
- It runs in the browser and is not connected to a phone line.
- Speech recognition depends on the browser and network.
- Free or limited API credits can run out.

## Next steps

- Store booking requests in a database
- Add real availability checks
- Connect a phone number for real calls