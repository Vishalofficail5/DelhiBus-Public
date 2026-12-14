const credit = 'Bus data provided by Delhi Transport Stack, Government of NCT of Delhi.'
const dtc = '<a href="https://dtc.delhi.gov.in/dtc/terms-conditions" target="_blank" rel="noopener noreferrer">DTC Terms &amp; Conditions</a>'
const maps = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>'

export const pages = {
  '/privacy': {
    title: 'Privacy Policy',
    intro: 'You can check buses without an account or location access. DelhiBus runs without ads, analytics or tracking cookies.',
    body: `
      <h2>Search and location</h2>
      <p>Search text stays in this browser. When you select a route, your browser requests its timetable and live positions using the route ID. With traffic enabled, it sends the approximate area shown on the map, rounded out to a grid about one kilometre wide.</p>
      <p>Nearby stops uses your location only when you ask and your browser allows it. The page calculates distances on your device. It keeps your position in memory until you reload or close the page. DelhiBus does not send your exact coordinates to its server.</p>
      <h2>What your browser remembers</h2>
      <p>Your browser can keep a copy of the timetable and check for changes before using it again. Live GPS responses are not saved in the browser cache.</p>
      <p>Saved routes, colours, day or night mode and the traffic setting stay in this browser. Tap a saved bookmark to remove it. Clear site data in your browser to erase all preferences. You can also revoke location access in site permissions.</p>
      <h2>Server requests</h2>
      <p>The server receives your connection address and the requested page or route. It keeps short-lived request counts in memory to limit repeated requests. The app does not keep a history of your trips or searches.</p>
      <h2>Map and external sites</h2>
      <p>Your browser requests streets directly from OpenStreetMap. Its servers can see your network address, browser information, the site origin and the map areas requested. See the <a href="https://osmfoundation.org/wiki/Privacy_Policy" target="_blank" rel="noopener noreferrer">OpenStreetMap Foundation privacy policy</a>.</p>
      <p>External links open other sites with their own privacy practices. See <a href="/contact">Contact &amp; feedback</a> for privacy questions.</p>`
  },
  '/terms': {
    title: 'Terms &amp; Conditions',
    intro: 'DelhiBus is a free, independent educational project. It is not operated, endorsed or approved by Delhi Transport Corporation (DTC) or the Government of NCT of Delhi.',
    body: `
      <h2>Using the tracker</h2>
      <p>Use the tracker to check routes, stops and recent bus positions. Do not disrupt service, bypass request limits or present DelhiBus estimates as official instructions.</p>
      <h2>Data and reuse</h2>
      <p>${credit} DelhiBus groups trips by direction and calculates arrival, traffic and depot estimates. The original providers retain their rights. This site does not grant permission to redistribute the complete raw bus feed.</p>
      <p>Street maps and depot boundaries are ${maps}. The depot boundaries are a selected extract under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">Open Database Licence 1.0</a>.</p>
      <h2>Availability and other terms</h2>
      <p>Data feeds and maps can change or become unavailable. Read the <a href="/disclaimer">accuracy and liability disclaimer</a> before planning a journey.</p>
      <p>The ${dtc} apply to the official DTC website. These DelhiBus terms cover this independent tracker.</p>`
  },
  '/disclaimer': {
    title: 'Disclaimer',
    intro: 'DelhiBus provides travel estimates. It is independent of DTC and the Delhi government. Check signs at your stop and the destination displayed on the bus before boarding.',
    body: `
      <h2>GPS updates and arrivals</h2>
      <p>The timer beside a bus shows how long ago its position was recorded. We check for updates every 30 seconds while the tracker is visible and hide readings older than three minutes. A bus missing from the map may still be running.</p>
      <p>Arrival estimates combine GPS readings with scheduled travel times. When a trip cannot be matched, we use the main route. A bus may turn back early. Scheduled times come from the timetable and do not confirm that a bus is running.</p>
      <h2>Traffic and depot status</h2>
      <p>Road colours estimate recent bus speeds. Stops and signals can affect those speeds. A depot label means a GPS reading fell inside a mapped boundary. It cannot confirm that the bus is parked or out of service.</p>
      <h2>Limits of responsibility</h2>
      <p>We cannot guarantee accurate positions, arrival times or uninterrupted service. To the extent permitted by law, DelhiBus is not responsible for delays, missed connections or losses caused by relying on these estimates. This does not limit rights that the law protects.</p>`
  },
  '/contact': {
    title: 'Contact &amp; feedback',
    intro: 'Describe a route error, a privacy concern or an issue with the tracker. Copy the note and share it with the person who sent you DelhiBus.',
    body: `
      <h2>Prepare a note</h2>
      <p>Leave out personal details, exact locations and account information. This page does not submit or save your note. Copying puts it on your device’s clipboard.</p>
      <label for="feedback">Your feedback</label>
      <textarea id="feedback" maxlength="2000" rows="8" autocomplete="off" spellcheck="false">DelhiBus feedback

Route and direction (if relevant)
Stop name (optional)
Date and time (IST)

What I noticed
What I expected</textarea>
      <button class="outline" id="copy">Copy note</button>
      <p role="status" id="copied"></p>
      <h2>Official enquiries</h2>
      <p>For bus service complaints, contact <a href="https://dtc.delhi.gov.in/" target="_blank" rel="noopener noreferrer">Delhi Transport Corporation</a> directly. DelhiBus cannot forward complaints to DTC.</p>`
  }
}

export const informationPaths=Object.keys(pages)

export function informationPage(path:any) {
  const page=pages[path as keyof typeof pages]
  if (!page) return
  const links=Object.entries(pages).map(([url,entry])=>
    `<a href="${url}"${path===url?' aria-current="page"':''}>${entry.title}</a>`).join('')
  return `<!doctype html>
<html lang="en" data-theme="night">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${page.title} · DelhiBus</title>
  <link rel="icon" href="/mark.svg">
  <link rel="stylesheet" href="/style.css">
  <script src="/info.js" defer></script>
</head>
<body class="info">
  <header>
    <a class="brand" href="/"><img src="/mark.svg" width="39" alt="">Delhi<span>Bus</span></a>
    <a class="return" href="/">← Tracker</a>
  </header>
  <main>
    <nav aria-label="Site information">${links}</nav>
    <article>
      <div class="meta">Updated 13 December 2026</div>
      <h1>${page.title}</h1>
      <p class="intro">${page.intro}</p>
      ${page.body}
    </article>
  </main>
  <footer><span>${credit}</span><span>${maps}</span></footer>
</body>
</html>`
}
