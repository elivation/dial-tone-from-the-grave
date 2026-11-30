# Dial Tone from the Grave

Category: Resurrection

Live: https://dial-tone-from-the-grave.vercel.app
Repo: https://github.com/elivation/dial-tone-from-the-grave (MIT)

In 1998 the line went dead. Tonight, someone picked up.

## Inspiration

Two dead things: the rotary phone and the printed phone book. The book could only find what you already knew the name of. If you did not know the plumber's name, you were stuck. Directory enquiries fixed that by putting a person on the line, and that person is the other thing I wanted back.

So the phone book comes back as a haunted switchboard. You dial, a ghost picks up, and the answer lands in a cursed phone book that understands what you mean.

## What it does

- Pick up the handset on a candle-lit desk and dial with a real rotary dial. Drag it on touch, or use the number keys.
- Dial 1023 and a ghost operator asks what you need. Say or type "someone to fix my geyser tonight in Edenvale" and the results open in The Dead Pages, a 3D phone book with exchange numbers like "HO 6-1019". Search is by meaning, using pgvector, so you do not need the trade or the business name.
- Open a listing and press Dial. The book dials for you and the ghost behind that listing picks up. The listing is circled in the book, and the book keeps its pages for the visit.
- Other numbers reach other ghosts: 666 is the night caretaker and 1313 is the spirit line, with listings such as a locksmith who works after midnight.
- Sometimes the phone rings by itself. A wrong number gets line crackle and a whisper.
- On a phone-sized screen the book becomes a Listings list with a Dial button on every entry.
- The real emergency numbers never connect. They show a plain notice instead of a ghost.

Every sound is generated in the browser. There are no recordings and no music. The operators speak through the browser's speech engine, and there is a typed box wherever voice does not work. Sound starts off, so there is a one-time "Turn sound on" nudge on the first pick up.

All businesses, people and numbers in The Dead Pages are fictional.

## How we built it

- Next.js (App Router) and TypeScript, with Tailwind.
- React Three Fiber for the desk, the phone, the dial and the book. A still poster shows until the first tap, and only then does the 3D scene load.
- Supabase Postgres with pgvector for meaning-based search. Listings are embedded once at seed time with the built-in gte-small model through an Edge Function.
- Claude (a small, fast Haiku model) for the ghost operators. Every call goes through one server route with a per-IP limit and a daily cap, and the API key never reaches the browser.
- Web Audio for the dial clicks, the finger stop clunk, the ring, the bell, the crackle and the book landing. The Web Speech API for voices.
- Vercel for hosting, with a daily cron that keeps the free Supabase project from pausing.

## How Kiro was used

The whole build ran from a Kiro spec in `.kiro/specs/dial-tone-from-the-grave/`: requirements with numbered acceptance criteria, a design with 16 correctness properties, and a task list worked through one task at a time. Each task went to a sub-agent that wrote the failing test first. The box was ticked only after lint, typecheck and the full test run were green. Test names carry the requirement they cover.

- Steering: six files in `.kiro/steering/` covering product rules, tech stack, structure, testing, engineering practices and writing style. The product rule against real brand names became a blocklist and a test over the seed data and every operator prompt. The writing rule against dashes became tests over user-facing text.
- Hooks: five in `.kiro/hooks/`, for lint on save, tests on save, a row level security check on migrations, an operator number safety check and a write-up refresh.
- Property tests with fast-check for the dial maths, the call state machine, the emergency number rule, rate limits, listing numbers and the session book.
- The spec changed as the build taught us things, and the git history shows it. For example, requirements grew from 7 to 15, and the design dropped a public read policy once it was clear the browser never talks to the database.

KIRO_USAGE.md in the repo has the details, with commits and code. It also covers what the hooks have and have not been seen to do.

An honest note: tasks 6 to 8 (the dial maths, the component and the drag) were done with Claude Code on 14 November while I waited for the Kiroween credits, and the goo rework was finished with Claude Code on 15 November when Kiro could not sign in. Both followed the spec and the steering files, and tasks.md records it.

## Challenges

- The Content Security Policy. The plan was a strict `script-src 'self'`, but Next.js writes inline bootstrap scripts into every page, and the browser blocked all eight of them on the home page. A nonce needs per-request rendering, which `cacheComponents` rules out. I kept the cache features and allowed inline scripts from our own origin only. The reasoning is in `next.config.ts`.
- Lighthouse. With the live 3D scene, mobile Performance sat at 66, with about 25 seconds of blocking time on a phone-class CPU. Instead of stripping the scene, the page shows a still render of it until the first tap.
- The goo on the dial. The first pass dripped. The second used recessed pools sized to the measured finger hole openings. The current one is bright lime jelly with domed pools. It took several rounds and re-renders of the poster to get there.
- A leaked password, almost. A psql error message echoed part of the database connection details. I rotated the password and wrote a small script that splits the URL itself, hands psql its settings through environment variables and prints only "psql failed" on a bad exit.
- The live model rejected `temperature`. The design said 0.7, the Haiku model returned a 400, and the design and a test now say no temperature is sent.
- A spec disagreeing with its own tooling. Kiro's validator rejects the wave graph in tasks.md, and one of its notes still said 13 properties when the design has 16. The graph shape has since been fixed.

## Accomplishments

- Lighthouse mobile on the live site, three runs on 24 November: performance 99, 99, 99, accessibility 100 and best practices 100 in all three. That was before the final polish round, and I have not rerun it since.
- 969 unit and property tests in 93 files, all passing on the latest run (`pnpm test`).
- 22 end-to-end tests passed against the live site on 24 November, including one real call to the operator. The suite has grown since and I have not rerun it against production.
- It works with a keyboard, with touch drag and on a small screen, and the dial has an accessible label.
- Nothing is scraped. Every business and person is invented.

## What we learned

- A spec with numbered acceptance criteria makes every test name traceable, and it also makes it obvious when the spec is wrong.
- Browser speech cannot be filtered or routed through Web Audio, so the ghosts sound like whatever voices your machine has. The crackle, hum and bell around the voice do the work of making it sound like a phone line.
- Mobile browsers tend to want speech to start from a tap, so the pick up click primes it.
- The cheap tests are the ones that catch the dumb mistakes: a test over every operator prompt for dashes and brand names costs almost nothing.

## What's next

- More ghosts and more spirit listings.
- Listen to it on more machines. The voices and the generated sounds vary a lot between them.
- Keep it up and free until 29 January 2027.

## Built with

Next.js, TypeScript, Tailwind CSS, React Three Fiber, Three.js, Supabase (Postgres, pgvector, Edge Functions), Claude API (Haiku), Web Audio API, Web Speech API, Vitest, fast-check, Playwright, Vercel, Kiro.

## Credits

Phone model: "WE500" by Skyice, CC BY 4.0, optimised for the web. Desk texture: Dark Wooden Planks from Poly Haven, CC0. Fonts: Special Elite and Nixie One, SIL Open Font Licence. Full credits are in the README.
