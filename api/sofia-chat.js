// Vercel serverless function: relays chat messages between the website and Sofia (Retell chat agent).
// The Retell secret key is read from the RETELL_API_KEY environment variable and never sent to the browser.

const AGENT_ID = "agent_3e80d4c5f7d5ad33c19692e0b1";
const RETELL_BASE = "https://api.retellai.com";
const MAX_MESSAGE_LENGTH = 1000;

async function retell(path, key, body) {
  const res = await fetch(RETELL_BASE + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error("Retell " + path + " failed with status " + res.status);
  return res.json();
}

// Today's date and the 14-day booking limit, in Austin's time zone, passed to Sofia as dynamic variables.
function austinDateVariables() {
  var fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric"
  });
  var today = new Date();
  var latest = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000);
  return {
    current_date: fmt.format(today),
    latest_booking_date: fmt.format(latest)
  };
}

function lastAgentReply(data) {
  var list = Array.isArray(data) ? data : (data && data.messages) || [];
  for (var i = list.length - 1; i >= 0; i--) {
    var m = list[i];
    if (m && (m.role === "agent" || m.role === "assistant") && m.content) return m.content;
  }
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  var key = process.env.RETELL_API_KEY;
  if (!key) {
    console.error("RETELL_API_KEY is not set");
    return res.status(500).json({ error: "Chat is not configured yet" });
  }

  var body = req.body || {};
  var message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: "Please type a message of up to " + MAX_MESSAGE_LENGTH + " characters." });
  }

  try {
    var chatId = typeof body.chat_id === "string" && body.chat_id ? body.chat_id : null;
    if (!chatId) {
      var created = await retell("/create-chat", key, {
        agent_id: AGENT_ID,
        retell_llm_dynamic_variables: austinDateVariables()
      });
      chatId = created.chat_id;
    }

    var completion = await retell("/create-chat-completion", key, { chat_id: chatId, content: message });
    var reply = lastAgentReply(completion);
    if (!reply) throw new Error("No agent reply in Retell response");

    return res.status(200).json({ chat_id: chatId, reply: reply });
  } catch (err) {
    console.error("Sofia chat error:", err && err.message);
    return res.status(502).json({ error: "Sofia is unavailable right now. Please try again in a moment." });
  }
};
