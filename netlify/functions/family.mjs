import { getStore } from "@netlify/blobs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  },
  body: JSON.stringify(body)
});

const hash = value => createHash("sha256").update(value).digest("hex");

function sameSecret(left, right) {
  const a = Buffer.from(left || "");
  const b = Buffer.from(right || "");
  return a.length === b.length && timingSafeEqual(a, b);
}

function cleanData(value) {
  const children = Array.isArray(value?.children) ? value.children.slice(0, 12) : [];
  const courses = Array.isArray(value?.courses) ? value.courses.slice(0, 300) : [];
  return { children, courses };
}

export const handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "仅支持 POST 请求" });
  try {
    const body = JSON.parse(event.body || "{}");
    const store = getStore("xiaoshuguang-families");

    if (body.action === "create") {
      const id = randomBytes(6).toString("hex");
      const secret = randomBytes(18).toString("base64url");
      await store.setJSON(id, {
        secretHash: hash(secret),
        data: cleanData(body.data),
        updatedAt: new Date().toISOString()
      });
      return json(200, { id, secret });
    }

    if (!body.id || !body.secret) return json(400, { error: "家庭邀请信息不完整" });
    const record = await store.get(body.id, { type: "json" });
    if (!record || !sameSecret(record.secretHash, hash(body.secret))) {
      return json(403, { error: "家庭邀请链接无效或已失效" });
    }

    if (body.action === "join") return json(200, { data: cleanData(record.data) });
    if (body.action === "save") {
      await store.setJSON(body.id, {
        ...record,
        data: cleanData(body.data),
        updatedAt: new Date().toISOString()
      });
      return json(200, { saved: true });
    }
    return json(400, { error: "未知操作" });
  } catch (error) {
    console.error("family sync error", error);
    return json(500, { error: "家庭同步服务暂时不可用" });
  }
};
