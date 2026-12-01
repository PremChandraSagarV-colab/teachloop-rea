# TeachLoop REA

A mobile-friendly, document-first learning workspace. Students add their own course material, ask an AI provider to extract topics or build an interactive real-world model, and practice explaining a topic. Teachers have a separate, role-checked class progress area. MongoDB backs shared accounts and class data; without MongoDB, the browser offers an explicitly local preview.

## Run it locally

1. Install Node.js 20 or newer.
2. In this folder, run `npm install`.
3. Set `MONGODB_URI` to a MongoDB Atlas connection string and set a long random `JWT_SECRET`. Set `TEACHER_INVITE_CODE` to a private code your school gives to teachers.
4. Run `npm start` and open `http://localhost:3000`.
5. Add an AI key in Settings if you want live topic extraction, REA models, and explanation feedback. Supported providers are OpenRouter, Google Gemini, and OpenAI-compatible endpoints. Keys are kept in the browser's local storage and sent to that provider when an AI feature runs.

For local-only UI exploration, open the site without configuring MongoDB, choose **Sign in → Student preview** or **Teacher preview**. Preview profiles and study data stay in that browser; they are not registered users and do not sync.

## Deploy on Render

1. Put this folder in a GitHub repository.
2. Create a free MongoDB Atlas database and allow the Render service to connect. Use a database-specific user and password.
3. In Render, create a Blueprint from the repository. `render.yaml` describes the Node service.
4. Add `MONGODB_URI` and `TEACHER_INVITE_CODE` as private environment variables. Render generates `JWT_SECRET` from the blueprint. Keep these values private.
5. Deploy, then open the Render URL on the student and teacher devices. Register the teacher with the invite code and share the class code with students.

The app does not deploy itself or need account credentials. The Render dashboard still requires the account owner to create the service and supply database credentials.

## Included

- Student/teacher account separation, password hashing, signed sessions, class codes, and teacher invite-code registration.
- PDF text extraction in the browser, plain-text and Markdown import, private or class-visible student sources, and teacher class sources.
- AI topic extraction, syllabus-grounded reverse teaching with a transparent score and feedback, and REA simulation generation rendered as safe, limited interactive models (XOR, AND, OR, or counter).
- Class progress summaries, peer requests, and class study-room messages.
- Local practice history and sources for no-database preview.

## Current limits

- The website cannot silently upload to NotebookLM; Google does not provide this app with a NotebookLM document-upload connection. Sources remain in TeachLoop and can be opened or copied into NotebookLM separately.
- AI needs a provider key. No free key is bundled. The selected provider receives the source text and explanation when you run an AI action.
- Browser-only AI keys are convenient for a student prototype but are not suitable for a public multi-user service. A production release should move provider calls to a server-side proxy with per-user quotas and abuse protection.
- Scanned PDFs need OCR; this version extracts selectable PDF text. Video recommendations and automatic phone/SMS messages are not included; the workspace does not claim to generate videos.
- Peer connect requires mutual requests, but this prototype does not expose phone numbers or send WhatsApp messages.
- The current room is one class discussion space with two channels. It is not an unlimited group builder and has no live push updates; refresh to load new posts.
- Teacher progress currently displays registered students' submitted reverse-teaching rounds. Students-only private groups are not exposed in the teacher dashboard.

## Privacy and security notes

Use non-sensitive course content in a classroom prototype. Do not collect student phone numbers or government identifiers. Store database and teacher invite credentials only in Render environment variables. Rotate `JWT_SECRET` if it is exposed. This prototype is not an institution-approved student information system.
