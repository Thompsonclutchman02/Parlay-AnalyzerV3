# Ideas backlog

Parked ideas, with what it would take. Move an item into work when it's picked up.

## Push notifications (parked 19 Dec 2026)

Alerts for the things people care about, even when the app is closed.

**Alerts**
- Starred matches and followed teams: kick-off, goals, full time
- Bet log: each pick won or lost, and the ticket result ("Your ticket won K492.86")

**What it needs**
1. **iPhone rules:** web push works only for the app added to the Home Screen (iOS 16.4+), after the user taps a "Turn on notifications" button inside it.
2. **A small database** (e.g. a free Supabase project) holding each device's push subscription, followed teams, starred matches and pending bet legs. Today all of this lives only in the phone's localStorage, so the server can't know who to alert.
3. **A background checker** every few minutes that reads ESPN and sends the alerts. Vercel's free plan only runs scheduled jobs once a day, so this would run as a Supabase scheduled function (pg_cron + edge function).
4. **VAPID keys** for web push: generate a key pair, put the public key in the app and both keys in the Vercel and Supabase settings.
5. **Service worker** to receive pushes and open the right screen when an alert is tapped.

**Open questions:** which alerts are on by default; quiet hours; one alert per goal or a summary.
