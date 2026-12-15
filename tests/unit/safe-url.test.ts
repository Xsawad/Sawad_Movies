import { describe, expect, it } from "vitest";
import { isBlockedHost, isSafePublicUrl } from "../../lib/safe-url";

describe("safe public URL validation", () => {
  it("accepts public http(s)", () => { expect(isSafePublicUrl("https://example.com/a")?.hostname).toBe("example.com"); });
  it("rejects private, local, credentialed, non-http", () => {
    for (const u of ["http://localhost/x", "http://127.0.0.1/x", "http://10.0.0.1/x", "http://192.168.1.1/x", "http://169.254.169.254/latest", "http://[::1]/x", "file:///etc/passwd", "javascript:alert(1)", "https://user:pass@example.com/"]) {
      expect(isSafePublicUrl(u)).toBeNull();
    }
  });
  it("blocks bare intranet names + integer IPs", () => { expect(isBlockedHost("intranet")).toBe(true); expect(isBlockedHost("2130706433")).toBe(true); });
});
