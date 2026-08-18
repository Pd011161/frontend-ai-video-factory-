# AI Video Factory — Frontend

React + Vite UI for the AI Video Factory pipeline: a 7-step wizard (Research → Script → Storyboard → Images → Video Prompts → Video → Merge) plus supporting panels for Characters/Brand/Menu config, Directors, Prompt Templates, and Usage Reports.

## Stack

- **React 19** + **TypeScript**
- **Vite 6** — dev server / build
- **Tailwind CSS 3** + `@tailwindcss/typography` + `tailwind-merge` + `clsx` + `class-variance-authority` — styling
- **Radix UI** (`@radix-ui/react-slot`) + `lucide-react` — primitives/icons
- **react-markdown** — renders LLM-generated synthesis text
- **Recharts** — Usage Report charts

## Requirements

- Node.js (any version supported by Vite 6 / npm)
- A running instance of the [backend](../backend/README.md)

## Setup

```bash
cd frontend
npm install
cp .env.example .env
```

Set `VITE_API_BASE_URL` in `.env` to the backend's origin (no trailing slash, no `/api` suffix — the API client adds it):

```
VITE_API_BASE_URL=http://localhost:8090
```

## Running

```bash
npm run dev
```

Opens at `http://localhost:5173` (pinned via `server.port` in `vite.config.ts`; Vite picks the next free port if it's taken). Other scripts:

```bash
npm run build      # tsc + vite build
npm run typecheck  # tsc --noEmit
npm run preview    # preview a production build
```

## Project layout

```
src/
  steps/       # Step1Research .. Step7Merge — one component per pipeline step
  panels/      # Non-pipeline screens: ManagePanel (Character + Brand + Menu),
               # DirectorsPanel, PromptsPanel, UsageReportPanel
  components/  # Shared UI: JsonPanel (edit/export), StoryboardView, ScriptDocView,
               # SceneCard, StoryboardShotCard, VideoPromptShotCard, OmniRefStrip,
               # VideoModal, FilmstripTimeline, JoinControls, DocVersionBar, RunPicker,
               # AnalysisPanel, SourcesPanel, SynthesisCard, ExportPdfButton,
               # EditableText, CopyBtn, GenerateBtn, StepChrome, ui/ (shadcn-style primitives)
  contexts/    # RunContext (active run), EditContext (click-to-edit path updates),
               # RunningStepsContext (per-step "is generating" → sidebar spinner),
               # VideoPromptGenContext (per-shot prompt regen), ConfigSyncContext (brand/menu staleness),
               # LightboxContext (image lightbox)
  hooks/       # useStepStream (SSE consumption), useVideoPromptGenApi, useCopy,
               # useConfirm, useDarkMode
  lib/         # api/ (typed backend client), editPath (immutable path-set), runtimeEstimate,
               # download, format, htmlExport, utils
```

## Architecture notes

- **Pipeline steps** stream progress via Server-Sent Events (`stepsApi.*` in `lib/api`, consumed with `for await (const ev of ...)`); each step owns its own generation state and only calls `onNext` on a **fresh** generation result — never on inline edits — so editing a field never force-navigates to the next step.
- **All steps stay mounted** (hidden via CSS, see `PipelineWithGate` in `App.tsx`) instead of unmounting on tab switch, so an in-flight SSE stream survives navigating away. `RunningStepsContext` is what surfaces that as a sidebar spinner / background banner.
- **Inline editing** goes through `EditContext`: a `(path, value) => void` updater passed down via `JsonPanel`, applied immutably with `lib/editPath.ts#setAtPath`. Components fall back to read-only rendering when no `EditContext` is present (e.g. outside an editable panel).
- **`JsonPanel`** is the standard wrapper around each step's structured document view — it provides the `EditContext`, and a collapsed "Advanced / Download" section for JSON/HTML download, PDF export, and raw-JSON editing.
- **Video engine per shot** — a shot can carry an `engine: "omni"` override that routes it to Gemini Omni Flash instead of Veo, with its own reference images (`OmniRefStrip`, `useVideoPromptGenApi`). The backend reads `video_gen.omni_model` for that path, so a storyboard can mix both engines without a global switch.
- **Media** (images/video) served by the backend is referenced via `resolveMediaUrl()` and rendered directly from `VITE_API_BASE_URL`.
- **`@` is aliased to `./src`** (`vite.config.ts`) — imports use `@/components/...` rather than relative paths.

## Backend

See [`../backend/README.md`](../backend/README.md) for API setup — the frontend expects it running at `VITE_API_BASE_URL`.
