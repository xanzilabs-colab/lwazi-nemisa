import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedPushEndpoint } from "./push.ts";

test("push subscriptions accept supported HTTPS provider endpoints only", () => {
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/subscription"), true);
  assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/subscription"), true);
  assert.equal(isAllowedPushEndpoint("https://wns2.notify.windows.com/w/?token=subscription"), true);
  assert.equal(isAllowedPushEndpoint("https://localhost/subscribe"), false);
  assert.equal(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/subscription"), false);
  assert.equal(isAllowedPushEndpoint("https://user@fcm.googleapis.com/fcm/send/subscription"), false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/fcm/send/subscription"), false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com.example.invalid/subscribe"), false);
  assert.equal(isAllowedPushEndpoint("https://example.invalid/subscribe"), false);
});
