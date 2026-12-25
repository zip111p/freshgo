# AI Use Log

Course: CP 2026 Capstone Project (Astana IT University)
Project topic: Development of FreshGo, a direct-ordering web service for small merchants in Astana, using React, NestJS and PostgreSQL (state exam)
Team: Yelzhan Zhandos, Issa Akhmet, Aron Davlyudov

Rules (from the course syllabus): AI use must be disclosed. Record the tool, the purpose, the affected parts of the work, and key prompts. Verify all claims and references yourself. Undisclosed AI use gives 0 points for the assignment.

## Entry template

- Date:
- Member:
- Tool:
- Purpose:
- Affected part of the work:
- Key prompt (short):
- How the output was verified or changed:

## Log

### 2026-12-18 - PA1 report drafting

- Member: team
- Tool: Claude (Anthropic), chat interface
- Purpose: narrowing the project topic, web search for candidate sources, drafting and formatting the PA1 report, creating this repository
- Affected part of the work: all sections of PA1 (problem definition, comparison of sources, baseline, technology stack, scope and success criteria)
- Key prompt (short): help with PA1 Problem Definition and Related Work for the FreshGo food and grocery delivery project
- How the output was verified or changed: sources [3] and [8] were opened and checked by the assistant; the team must still check every figure and reference against the original source before submission

### 2026-12-20 - PA2 report, thin slice and PoC

- Member: team
- Tool: Claude (Anthropic), chat assistant with code execution, web search and browser access
- Purpose: drafted the SRS, backlog, risk register, ADRs and plan; wrote the NestJS thin slice, tests and PoC runner; ran the tests and PoC; built the PA2 PDF; uploaded the repository files
- Affected part of the work: all sections of PA2; backend/, poc/, docs/ and .github/workflows/ci.yml
- Key prompt (short): make ready-to-submit reports for both assignments following the Moodle criteria; black and white; team of three; state exam
- How the output was verified or changed: 23 tests passed in 3 consecutive local runs; type check passed; PoC results copied by script from poc/results/results.json; ISO 29148, ISO 42010, Law 94-V and the PostgreSQL isolation documentation were checked on the web. Effort estimates, risk probabilities, capacity and roles are AI-proposed and must be confirmed by the team. GitHub Actions did not run on 2026-12-20 because the account is locked for a billing issue.
