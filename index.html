const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  },
  body: JSON.stringify(body)
});

export const handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "仅支持 POST 请求" });
  if (!process.env.OPENAI_API_KEY) {
    return json(503, { error: "尚未配置语音服务密钥" });
  }

  try {
    const { audio, mimeType = "audio/webm" } = JSON.parse(event.body || "{}");
    if (!audio) return json(400, { error: "没有收到录音" });
    const bytes = Buffer.from(audio, "base64");
    if (bytes.length > 5 * 1024 * 1024) return json(413, { error: "录音太长，请控制在45秒内" });

    const extension = mimeType.includes("mp4") ? "m4a" : mimeType.includes("wav") ? "wav" : "webm";
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: mimeType }), `schedule.${extension}`);
    form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
    form.append("language", "zh");
    form.append("response_format", "json");
    form.append("prompt", "这是一位中国家长口述孩子的暑期课程安排，常包含日期范围、星期、时间、孩子昵称、课程、地点、接送人和提前提醒。请准确保留日期和数字。");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("transcription failed", response.status, result?.error?.type);
      return json(502, { error: "语音服务暂时不可用，请稍后重试" });
    }
    return json(200, { text: result.text || "" });
  } catch (error) {
    console.error("transcription error", error);
    return json(500, { error: "录音处理失败" });
  }
};
