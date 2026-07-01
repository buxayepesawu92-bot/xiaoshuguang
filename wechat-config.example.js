// 公众号认证后再启用。不要把 AppSecret 写进网页代码。
window.XSG_WECHAT = {
  enabled: false,
  appId: "",
  jsSdkSignatureEndpoint: "/api/wechat/signature",
  messageReminderEndpoint: "/api/reminders/subscribe"
};
