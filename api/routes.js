// Vercel Serverless Function: Server-side proxy for Google Routes API v2.
// Keeps GOOGLE_ROUTES_SERVER_KEY private on the server without exposing it to the browser.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GOOGLE_ROUTES_SERVER_KEY || process.env.GOOGLE_MAPS_BROWSER_KEY;
  if (!apiKey) {
    return res.status(501).json({
      error: "GOOGLE_ROUTES_SERVER_KEY not configured",
      fallbackRequired: true
    });
  }

  try {
    const { origin, destination } = req.body || {};
    if (
      !origin || !destination ||
      typeof origin.lat !== "number" || typeof origin.lng !== "number" ||
      typeof destination.lat !== "number" || typeof destination.lng !== "number"
    ) {
      return res.status(400).json({ error: "Invalid origin or destination coordinates" });
    }

    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters"
      },
      body: JSON.stringify({
        origin: {
          location: { latLng: { latitude: origin.lat, longitude: origin.lng } }
        },
        destination: {
          location: { latLng: { latitude: destination.lat, longitude: destination.lng } }
        },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        units: "METRIC"
      })
    });

    if (!response.ok) {
      const text = await response.text();
      return res.status(response.status).json({ error: "Google Routes API error", detail: text });
    }

    const data = await response.json();
    const route = data.routes && data.routes[0];
    if (!route) {
      return res.status(404).json({ error: "No driving route found" });
    }

    const distanceKm = parseFloat(((route.distanceMeters || 0) / 1000).toFixed(1));
    const seconds = parseInt(String(route.duration || "0s").replace("s", ""), 10) || 0;
    const durationMin = Math.max(1, Math.round(seconds / 60));

    return res.status(200).json({
      provider: "google_routes_v2",
      distanceKm,
      durationMin
    });
  } catch (err) {
    return res.status(500).json({ error: "Internal routing error", message: err.message });
  }
}
