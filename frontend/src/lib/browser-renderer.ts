// Renderer hints only affect presentation. Android browser tabs keep their
// normal effects. The stock WebView marker also covers remote gateways.
export function isAndroidWebView(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent) && /(?:;\s*wv\b|\bWivreLocal\/1\b)/i.test(userAgent);
}
