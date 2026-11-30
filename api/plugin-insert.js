// /api/plugin-insert: the Figma plugin's insert count. The studio inside the
// plugin sends one empty POST here each time a design is inserted into a
// Figma file (countPluginInsert in src/components/analytics.jsx), and the
// count is read from Vercel's request metrics for this route. Nothing is
// read from the request and nothing is stored, as /privacy says.
//
// No CORS headers: the plugin's frame sends it with sendBeacon, which needs
// no answer it can read.

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  return res.status(204).end();
}
