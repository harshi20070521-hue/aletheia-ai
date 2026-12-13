# Aletheia — Autonomous Scientific Research Agent for AGI & Beyond

> **Ask. Explore. Discover.**  
> Built for **Agent Stack 48 — AI Agents & Tools Hackathon** (Track: *Specialized AI Agents* · Human+AI Collaboration & Trust).

Aletheia is a full-stack autonomous scientific research system that transforms a natural-language research question into a transparent, citation-verified scientific workspace. Rather than generating unsupported answers in a single prompt, Aletheia plans literature queries, retrieves real peer-reviewed records from academic databases (**arXiv, OpenAlex, Semantic Scholar, Crossref**), deduplicates and ranks retrieved papers, extracts verifiable evidence excerpts, isolates methodological contradictions and research gaps, generates falsifiable hypotheses with experimental protocols, audits every citation programmatically, and traces every claim back to its source record.

---

## Agent Stack 48 Architecture (`Reason → Connect → Act → Prove`)

```mermaid
flowchart LR
    User["Researcher Question"] --> Validate["Input Validation & Config"]
    Validate --> Reason["REASON: Gemini Research Planner<br/>(Objective, Concepts, Subquestions, Queries)"]
    Reason --> Connect["CONNECT: Live Academic Tools<br/>(arXiv Atom, OpenAlex, Semantic Scholar, Crossref)"]
    Connect --> Normalize["Deduplication & Multi-Factor Ranking"]
    Normalize --> Sufficiency{"Bounded Sufficiency<br/>(<4 unique papers?)"}
    Sufficiency -->|Yes (max 1 extra query)| Connect
    Sufficiency -->|No / Sufficient| Act["ACT: Grounded Evidence Synthesis<br/>(Extractions, Comparisons, Gaps, Falsifiable Hypotheses)"]
    Act --> Prove["PROVE: Programmatic Citation Audit<br/>(ID/DOI/arXiv/URL Checks + Crossref Cross-Check)"]
    Prove --> Graph["Deterministic Knowledge Graph & Report"]
    Graph --> Store["Persistent JSON Store + SSE Stream"]
    Store --> UI["8-View Scientific Observatory Workspace"]
```

---

## Autonomous Agent Lifecycle

```mermaid
stateDiagram-v2
    [*] --> planning
    planning --> searching: Structured queries generated
    searching --> retrieving_papers: Academic APIs queried
    retrieving_papers --> analyzing_evidence: Papers deduplicated & ranked
    retrieving_papers --> failed: Zero papers retrieved
    analyzing_evidence --> comparing_findings: Grounded claims extracted
    comparing_findings --> identifying_gaps: Tensions & coverage analyzed
    identifying_gaps --> generating_hypotheses: Candidate gaps isolated
    generating_hypotheses --> verifying_citations: Unverified proposals formulated
    verifying_citations --> generating_report: Citations & DOIs audited
    generating_report --> completed: Report & Knowledge Graph built
    analyzing_evidence --> partially_completed: AI error (papers preserved)
    planning --> cancelled: User cancelled
    searching --> cancelled: User cancelled
```

---

## Core Capabilities

- **Autonomous Multi-Stage Pipeline**: Executes planning, multi-source academic search, bounded refinement, evidence extraction, comparative analysis, gap discovery, hypothesis formulation, citation verification, and report generation automatically from a single prompt—with live SSE progress, **Cancel**, and **Retry**.
- **Real Academic Tooling (No Fabricated Citations)**:
  - **arXiv** (`export.arxiv.org` Atom API)
  - **OpenAlex** (`api.openalex.org/works`)
  - **Semantic Scholar** (`api.semanticscholar.org/graph/v1/paper/search`)
  - **Crossref** (`api.crossref.org/works` + bounded DOI verification)
  - Transparent source coverage status (`success`, `rate_limited`, `unavailable`, `disabled`, `error`) without silent demo fallbacks.
- **End-to-End Evidence Traceability (`EvidenceDrawer`)**: Click **Evidence** on any insight, finding, graph node, gap, hypothesis, or citation to trace `Research Question → Source Paper (title, authors, year, verification badge, external link) → Direct Source Excerpt → AI Interpretation → Related Gap/Experiment`.
- **8 Synchronized Scientific Views**:
  1. **Research Dashboard**: Query intake, live stage tracker, programmatic snapshot metrics, insights with evidence inspection, and tabbed report preview.
  2. **Knowledge Graph**: Interactive SVG constellation (`paper`, `author`, `concept`, `theme`, `gap`, `hypothesis`) distinguishing verified structural links (solid) from AI-inferred conceptual links (dashed), with pan, zoom, fit-to-screen, and filters.
  3. **Compare Studies**: Side-by-side comparison matrix across up to 4 selected papers, null-safe field extraction, shared findings, methodological differences, and contradictions.
  4. **Research Gaps**: Searchable, filterable gap cards with epistemic distinction banners, missing evidence, scope limits, Save Gap, and targeted hypothesis generation.
  5. **Hypotheses**: Explicitly labeled *AI-Generated Unverified Proposals* with independent/dependent variables, evaluation metrics, falsification criteria, Markdown export, and on-demand alternative hypothesis synthesis.
  6. **My Library**: Persistent archive for papers, gaps, hypotheses, and reports, collection management (create/rename/assign), BibTeX export, and previous research session switcher.
  7. **Full Research Report**: Publication-style report with sticky Table of Contents, clickable citation links, methodology/query transparency, Markdown export, BibTeX export, and Print/PDF.
  8. **Settings**: Researcher profile, 4 academic source toggles, max papers (`4–12`), standard/deep mode, citation style (`BibTeX`, `APA`, `IEEE`), accessibility toggles, and live system readiness diagnostics.

---

## Security & Scientific Integrity Safeguards

- `GEMINI_API_KEY` and optional academic keys stay strictly server-side (`server.ts`, `/server/*`); zero secrets are exposed in client bundles.
- Retrieved external paper titles and abstracts are sanitized (`sanitizeExternalText`) and wrapped inside `<UNTRUSTED_ACADEMIC_RECORD>` delimiters during Gemini synthesis to mitigate indirect prompt injection.
- External links are validated (`http:` / `https:` only) and citation verification prunes hallucinated or ungrounded `paperIds` before persistence.
- `Demo Mode` (`DEMO_SESSION`) is explicitly separated from `Live Research` (`isDemo: false`).

---

## Setup & Local Development

### 1. Prerequisites
- Node.js `v22+`
- A `GEMINI_API_KEY` (configured via environment or Secrets panel)

### 2. Environment Variables (`.env`)
See `.env.example`:
```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
GEMINI_MODEL="gemini-4-hydrogen"
APP_URL="http://localhost:3000"
# Optional academic API keys for higher quotas:
OPENALEX_API_KEY=""
SEMANTIC_SCHOLAR_API_KEY=""
CROSSREF_MAILTO="research@aletheia.science"
```

### 3. Install, Test, Lint & Run
```bash
npm install
npm test          # Runs deterministic unit tests in tests/research.test.ts
npm run lint      # TypeScript type-check (tsc --noEmit)
npm run dev       # Starts full-stack Express + Vite server on port 3000
```

### 4. Production Build & Start
```bash
npm run build     # Builds production Vite bundle to dist/
NODE_ENV=production npm start
```

---

## Hackathon Demo Walkthrough (2 Minutes)

1. Open Aletheia and note the **Demo Mode** indicator on the baseline AGI session (zero unrequested API calls on load).
2. Enter a live research question (e.g., *"How do test-time compute and world models affect out-of-distribution generalization in AGI?"*) and submit.
3. Watch the **Aletheia Agent** progress live via Server-Sent Events through Planning → Academic API Search → Evidence Analysis → Gap Discovery → Hypothesis Generation → Citation Audit.
4. Click **Evidence** on a Key Insight to inspect the exact retrieved paper, verification status, original URL, and quoted abstract excerpt.
5. Navigate through **Knowledge Graph**, **Compare Studies**, **Research Gaps** (trigger **Generate Hypothesis** on a gap), **Hypotheses** (inspect falsification criteria & export Markdown), **My Library**, and **Full Research Report** (export `.md` / `.bib` / Print).

---

## Known Limitations & Future Work

- **Abstract-Level Coverage**: Public academic endpoints (arXiv, Crossref, OpenAlex, Semantic Scholar) provide titles, metadata, and abstracts rather than full PDF body parsing in real time. Aletheia surfaces `evidenceAvailability` transparently (`abstract` vs `metadata_only`).
- **Shared IP Rate Limits**: OpenAlex and Semantic Scholar free endpoints may return `HTTP 429` under shared cloud IPs without optional API keys; Aletheia records per-source status transparently and continues with healthy sources such as `arXiv` and `Crossref`.
- **Future Work**: Full-text GROBID/PDF section chunking, citation-graph multi-hop snowballing, and multi-user authentication with cloud database synchronization.
