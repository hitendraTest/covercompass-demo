# Cover Compass Go: delivery pipeline demo

A small broker quote app on the Cover Compass Go stack, with a pipeline that builds one image,
releases it in small steps and rolls back by itself when a release is bad.

Steps 1 ("Auto-deployment") and 2 ("Security by design") of 6 are built, and step 3 ("Quality and
security gates") is started. The rest is listed under [Roadmap](#roadmap).

## How a change reaches production

```mermaid
flowchart LR
  A[Merge queue] --> B[Build and scan] --> C[Sign and attest] --> D[GitOps commit] --> E[Staging checks]
  E --> F[Canary 5 %] --> G[25 %] --> H[50 %] --> I[100 %, Jira ticket closed]
  F & G & H -->|a check fails| R[Back to stable, bug ticket, Slack alert]
```

| Stage | What happens | Technology and service | Where |
| --- | --- | --- | --- |
| 1. Merge queue | Lint, format, tests, build and API type check run on the pull request, then again on top of the latest `main` | GitHub Actions, GitHub merge queue | `.github/workflows/ci.yml` |
| 2. Build and scan | One image is built and pushed. The release stops on a fixable high or critical vulnerability. A list of everything in the image (SBOM) is saved | Docker BuildKit, GitHub Container Registry (GHCR), Trivy, SPDX | `Dockerfile`, `release.yml` |
| 3. Sign and attest | The image digest is signed. The SBOM and the build record (provenance) are attached to it. No key is stored anywhere | Cosign (Sigstore), GitHub OIDC, SLSA provenance | `release.yml` |
| 4. GitOps commit | The release agent checks the signature, then writes the new digest to the `gitops` branch. It is a plain script, not an AI agent | Bash, Kustomize, Cosign, Git | `gitops.yml`, `scripts/gitops-commit.sh` |
| 5. Staging | Smoke, API contract and load checks run against the new image | curl, k6, kind | `scripts/staging-check.sh`, `tests/load.js` |
| 6. Production canary | Traffic moves 5 % → 25 % → 50 % → 100 %. Four checks run at each step | Argo CD, Argo Rollouts, Traefik, Prometheus | `deploy/`, `platform/` |
| 7. Promote or roll back | Promoted: the Jira ticket is closed. Failed: all traffic returns to stable, a bug is opened and Slack is told | Argo Rollouts notifications, Jira Cloud API, Slack webhook | `platform/argo-rollouts/notifications.yaml` |

### The four canary checks

| Check | Passes when |
| --- | --- |
| Error rate | under 1 % of canary requests fail |
| p95 latency | at or under 500 ms |
| CPU saturation | under 80 % of the container limit |
| Quotes accepted (business metric) | within 30 % of the stable version's rate |

One failed check rolls the release back. If a check has no data, for example because there is no
traffic, the rollout pauses for a person. The limits are in `deploy/base/analysis.yaml`.

### The app

React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form with Zod,
and types generated from an OpenAPI file, at the version ranges in the Cover Compass Go
`package.json`. nginx serves it. Tests use the runner built into Node, so nothing was added to
the stack. nginx also answers `POST /api/quotes` as a stand-in for the backend.

## Security by design: agents are untrusted workers

An agent reads text that anyone can write, so nothing it reads or produces is trusted.

| Control | What it does | Technology and service | Where |
| --- | --- | --- | --- |
| Who can start an agent | Work starts only when a person with write, maintain or admin permission adds the label `agent` to an issue | GitHub Actions, GitHub REST API | `agent.yml`, `scripts/agent/check-labeler.sh` |
| Hidden text | HTML comments, zero-width, bidirectional and other invisible characters are removed before an agent reads the text | Node.js | `scripts/agent/sanitize.mjs` |
| Text is data | Issue text travels as a file. It is never placed in a workflow expression or a shell command | GitHub Actions artifacts | `agent.yml` |
| Sandbox | Each ticket runs in a new non-root container with a read-only system and no capabilities. The container, its files and its network are deleted afterwards | Docker, GitHub-hosted runners | `scripts/agent/run-sandbox.sh`, `platform/agent-sandbox/` |
| Outbound traffic | Only HTTPS to the hosts in `allowlist.txt`. Everything else is blocked, also DNS | Docker internal network, a small Node.js proxy | `platform/agent-sandbox/proxy.mjs` |
| No secrets | The sandbox gets no token at all. A separate job, which never runs agent code, holds a token for this repository only | GitHub Actions job permissions | `agent.yml` |
| Checks before the pull request | Format, lint, unit tests and build run on the agent's change inside the sandbox, and the scans below run on it too. If one fails, no pull request is opened | Docker, Node.js, Gitleaks, Semgrep, Trivy | `scripts/agent/check-patch.sh`, `platform/agent-sandbox/checks.sh` |
| Stop button | One button blocks new agent runs and cancels the running ones | GitHub Actions, GitHub REST API | `pause-agents.yml`, `scripts/agent/pause.sh` |
| Run log | Every agent run and every pause is written to the `agent-log` branch: who, when, which ticket, each stage and the result | Git | `scripts/agent/log.sh`, `scripts/agent/record.mjs` |
| Pull requests only | The agent's patch is checked and pushed to a new `agent/*` branch, then opened as a pull request | Git, GitHub CLI | `scripts/agent/publish.sh` |
| Protected files | An `agent/*` branch may change only `src/`, `docs/`, `README.md` and `index.html`, without the API contract, generated types and settings files inside them. For anything else the required check `Agent path guard` fails. It points out changed existing tests, so that a person reviews them. It runs from `main`, so a branch cannot change it | GitHub Actions, GitHub REST API | `agent-guard.yml`, `scripts/agent/check-paths.mjs` |
| Code owners | A person must approve every change to protected files and to tests | GitHub CODEOWNERS | `.github/CODEOWNERS` |
| Pinned actions, least permissions | CI fails when an action is not pinned to a full commit SHA or a job does not state its permissions | Node.js | `scripts/check-workflows.mjs` |
| No static keys | Images are signed with a short-lived identity. No cloud key exists in this repository | GitHub OIDC, Sigstore | `release.yml` |
| Signed images only | The cluster admits our image only when `release.yml` on `main` signed it and attached its SLSA provenance. A second policy keeps every other image out of the app namespaces | Kyverno 1.20, Cosign (Sigstore) | `platform/kyverno-production/` |
| Feature flag | Quote submission can be switched off without a new image or a restart. The form is disabled and nginx refuses the request | Kubernetes ConfigMap, nginx, Argo CD | `scripts/set-flag.sh`, `feature-flag.yml` |
| Shell alert | Falco reports any shell inside the app container | Falco 0.45 (eBPF) | `platform/falco/` |

The agent is **Codex** (OpenAI's coding program), see below. To try the sandbox on your computer,
start Docker and run `bash scripts/agent/test-sandbox.sh`.

### The coding agent

Codex reads the ticket and the rules in `platform/agent-sandbox/agent-instructions.md`, changes the
app and runs lint, tests and build itself. It can add pages, forms and components. It cannot add npm
packages or change the pipeline.

| Setting | Where | Default |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | **Settings → Environments → agent → Environment secrets** | none, needed |
| `AGENT_MODEL` | The same page, under **Environment variables** | `particle-ai/particle-1:free` |
| `AGENT_PROVIDER` | The same page. `openai` uses the paid OpenAI API and the secret `OPENAI_API_KEY` | `openrouter` |

- **The key never enters the sandbox.** A separate container, the model gateway
  (`platform/agent-sandbox/model-proxy.mjs`), holds it and adds it to each request.
- **Limits per ticket:** 40 requests, 30 minutes, one model, and a budget of 1 million weighted tokens
  (about 2 US dollars with `gpt-6.2-sol` in December 2026). With OpenRouter, only models that end in
  `:free` are accepted.
- **OpenRouter allows 50 free requests a day** per account, or 1000 after buying 10 credits. A ticket can
  use up to 40.
- **When a free model is busy** (error 429), OpenRouter uses one of two other free models. If all are
  busy, the gateway waits and asks again for up to 4 minutes. Refused tries do not count towards the 40
  requests. If it still fails, the step "Run in the sandbox" shows the reason under "Model gateway".
- **Free models may keep or train on what they receive.** They get the ticket and the code, so never
  put personal details in a ticket. The logs of a run are public when the repository is.
- Do not use a ChatGPT login here. OpenAI does not allow it for public repositories.

`bash scripts/agent/test-codex.sh` proves the set-up without an account.

### Stop all agents

Open **Actions → Pause agents → Run workflow**, choose **pause** and give a reason. New runs are blocked
first, then running ones are cancelled, usually within a minute. Choose **resume** to allow agents
again. An `agent` label added during a pause is not picked up later: remove it and add it again.
Pull requests that agents already opened stay open.

### The control tower

Open `/control-tower` in the app. It reads this public repository from the browser, without a key.

| Part | Shows |
| --- | --- |
| Agent status | Whether agents are ready, running or paused, and a link to **Pause agents** |
| Tasks | Every ticket and pull request: pending, agent running, agent failed, to review, done or not merged |
| Processes | The latest runs of every workflow, the active ones first |
| Details | The stages and steps with their times, live while they run. For an agent run also the model, requests and tokens |

- **New task**, **Resume** and **Pause** finish on GitHub, with your own account. The page holds no
  key on purpose: agents write code for this site, so a key in it could be stolen.
- **Resume a failed agent:** open the task and press **Resume on GitHub**, then **Re-run jobs → Re-run
  failed jobs**. The page says what to do when the run is older than 7 or 30 days.
- **The full text output** of a step is only on GitHub, for people who are signed in.
- **GitHub allows 60 requests an hour** for each internet address. The page reads every 30 seconds
  while something runs, and slows down when few requests are left.

### See what agents did

The `agent-log` branch has one file per run in `runs/`, and one per pause or resume in `controls/`.
A record holds fingerprints (SHA-256) of the ticket and the patch, not their text. The branch appears
after the first record. Someone with write access could still change it, so protect it as described
below.

### Scans on every pull request

| Scan | Looks for | Technology and service |
| --- | --- | --- |
| Secrets | Passwords, tokens and keys in every commit, also deleted ones | Gitleaks |
| Code | Unsafe code in the app, scripts and workflows | Semgrep, public rules and `platform/scanners/semgrep.yaml` |
| Packages and configuration | Known high or critical vulnerabilities that have a fix, also in build tools, and unsafe Dockerfiles or Kubernetes files | Trivy |

Run `bash scripts/scan.sh` to scan on your computer, and `bash scripts/test-scan.sh` to see planted
problems being caught. Both need Docker. Comments such as `nosemgrep`, `gitleaks:allow` or
`eslint-disable` have no effect. A false positive or an accepted risk goes into
`platform/scanners/trivyignore.yaml` (or `.gitleaksignore`) with a reason, and a code owner approves
it. Some entries there **expire**: the check then fails until the problem is fixed or accepted again.

The Semgrep rules and the vulnerability list are downloaded at every run, so a pull request can fail
on a problem that was published today.

### Turn on the protection

The checks run by themselves, but only these settings make them block a merge. Rulesets on a
private repository need GitHub Pro.

1. **Issues → Labels → New label**: create the label `agent`.
2. **Settings → Actions → General**
   - Workflow permissions: **Read repository contents**, and turn on **Allow GitHub Actions to
     create and approve pull requests**. Agents need it to open one.
   - Turn on **Require actions to be pinned to a full-length commit SHA**.
3. **Settings → Rules → Rulesets → New branch ruleset**, target `main`, enforcement **Active**
   - Restrict deletions, and block force pushes.
   - Require a pull request: 1 approval, **Require review from Code Owners**, dismiss stale
     approvals, and require approval of the most recent push.
   - Require status checks: `App checks`, `Delivery checks`, `Sandbox checks`,
     `Security scans` and `Agent path guard`, each with **GitHub Actions** as the source. Require
     branches to be up to date, or use the merge queue.
   - Bypass list: empty if you have a second reviewer. You cannot approve your own pull request, so
     if you work alone, add **Repository admin** with **For pull requests only**.
4. **A second ruleset**, targets `gitops` and `agent-log`: restrict deletions and block force pushes.
   Do not require a pull request there, because workflows write to them.

CI on a pull request from an agent waits until you press **Approve workflows to run**. That is a
GitHub rule for pull requests opened with the workflow token. Read the change first.

If you make the repository public, GitHub blocks `pull_request_target` by default. Allow it for
`agent-guard.yml` with an Actions event policy, or the required check never reports.

### Prove the runtime controls

```bash
bash scripts/cluster-up.sh        # once
bash scripts/security-demo.sh     # flag off and on, shell alert, unsigned image refused
```

Your images are built locally and are not signed, so the two Kyverno policies are not part of the
local canary demo. The script adds them, tests them and removes them. To prove the real signature,
open **Actions → Security proof → Run workflow**: it uses the image that staging runs.

### Switch off quote submission

Open **Actions → Feature flag → Run workflow**, or run `bash scripts/set-flag.sh production off`.
It commits `production/flags.yaml` to the `gitops` branch and Argo CD applies it. Pods pick it up
within about two minutes. Do not switch it during a canary: the "quotes accepted" check then has
nothing to compare and can pause or roll back the release.

## Run it on your computer

The app needs Node 22.18 or newer:

```bash
npm ci
npm run dev
```

The full canary also needs [Docker](https://docs.docker.com/get-started/get-docker/),
[kubectl](https://kubernetes.io/docs/tasks/tools/) and [kind](https://kind.sigs.k8s.io/), with
port 8080 free. On Windows, use WSL.

```bash
bash scripts/cluster-up.sh       # local cluster with Traefik, Prometheus and Argo Rollouts
bash scripts/canary-demo.sh      # one good release, then one broken release
kind delete cluster --name covercompass
```

The second script releases a good version up to 100 %, then a version that rejects every quote,
and fails unless the bad one is rolled back. The Jira and Slack messages go to a small in-cluster
"outbox" that prints them, so no accounts are needed.

## Public demo site on Netlify

Netlify builds a preview for every pull request and publishes `main` as the live site. It shows the
app only: the signed image, canary and rollback run in Kubernetes. A merge goes live on Netlify
without waiting for them. `/api/quotes` is a stand-in that stores nothing.

In Netlify, import this repository from GitHub and keep the build settings, which come from
`netlify.toml`. Add no secrets there, because previews build code from pull requests.

The Help center page (`/help`) saves requests in Netlify Forms. Turn it on once under **Forms → Enable
form detection**, then deploy again. Until then, and in Kubernetes, the page says that the request was
not sent. Requests from previews are saved too. They hold contact details, so delete them regularly.

## Control tower

The page `/control-tower` shows every ticket with its pull request, stage, CI result and Netlify
preview, and every pull request without a ticket. The form fills in a new ticket on GitHub, where you
press **Create** with your own account. With **Start the coding agent** ticked, the ticket gets the
label `agent`. That needs write access, so a stranger cannot start an agent.

- **No key.** The browser reads the public GitHub API. GitHub allows 60 requests an hour per network
  address and one refresh takes 5. The page refreshes itself every 10 minutes. It does not work when
  the repository is private.
- **It reads the latest 100** tickets and pull requests together, comments, and runs of each kind.
- **Done** means that the pull request is merged or the ticket is closed as completed. It does not
  mean that the Kubernetes release finished.
- Reviews and merges stay on GitHub, behind the rules for `main`.

## Set it up on GitHub

### Part A: GitHub only

1. Push this repository to GitHub with `main` as the default branch.
2. Open the **Actions** tab and watch **Release**. No secrets are needed. Without a cluster, the
   staging checks and the canary run in throwaway kind clusters inside the GitHub runner.
3. Look at the results: the image under **Packages**, and the `gitops` branch with the exact
   manifests for `staging` and `production`.
4. Protect `main` under **Settings → Rules → Rulesets**: require a pull request, and require the
   checks `App checks` and `Delivery checks`. If the option is there, also turn on
   **Require merge queue**.

Which protection you can use depends on who owns the repository:

| Repository | Rulesets | Merge queue |
| --- | --- | --- |
| Personal account, private | Needs GitHub Pro | Not available |
| Personal account, public | Yes | Not available |
| Organization, public | Yes | Yes |
| Organization, private | Needs GitHub Team or Enterprise Cloud | Needs Enterprise Cloud |

Without a merge queue, turn on **Require branches to be up to date before merging**. It gives the
same guarantee, but you update and merge pull requests one at a time.

> Cosign's keyless signing writes a record to Sigstore's public log. It contains the repository
> and workflow name, not the code. This also happens for private repositories.

### Part B: your own cluster and accounts

| You provide | Then do this |
| --- | --- |
| Kubernetes cluster | Install Argo CD. Apply `platform/argo-rollouts`, `platform/traefik` and `platform/prometheus` with `kubectl apply --server-side -k` (use `-f platform/prometheus/prometheus.yaml` for Prometheus). Leave out what the cluster already has |
| Repository access for Argo CD | Check the repository address in `platform/argocd/applications.yaml`, connect it in Argo CD if it is private, then apply the file |
| GHCR pull access (private image) | Create a secret named `ghcr-pull` in both namespaces, using a token with `read:packages` |
| Signature checks | Run `kubectl apply --server-side -k platform/kyverno`, wait until it is ready, create the secret `ghcr-pull` in the `kyverno` namespace too, then `kubectl apply -k platform/kyverno-production`. If the GHCR package is public, remove `credentials` from `signed-image.yaml` instead |
| Shell alerts | Run `kubectl apply --server-side -f platform/falco/falco.yaml`. Alerts are written to the Falco log as JSON: connect that log to the place where your team gets alerts |
| Two host names | Replace `covercompass.example` and `staging.covercompass.example` in `deploy/overlays`. Add TLS in Traefik |
| Existing Prometheus | Copy the two scrape jobs and change the `prometheus` address in `deploy/base/analysis.yaml` |
| Slack incoming webhook | Add it to the secret below as `slack-webhook-url` |
| Jira Cloud account and API token | Add them to the secret below. In `platform/argo-rollouts/notifications.yaml`, set the site address, the project key and the id of your "Done" transition |

```bash
kubectl -n argo-rollouts create secret generic argo-rollouts-notification-secret \
  --from-literal=slack-webhook-url=... --from-literal=jira-email=... --from-literal=jira-api-token=... \
  --dry-run=client -o yaml | kubectl apply -f -
```

Last, set two repository variables under **Settings → Secrets and variables → Actions →
Variables**: `STAGING_URL` to your staging address, and `PRODUCTION_CLUSTER` to `true`. The
pipeline then checks the real staging and leaves the canary to your cluster.

To link a release to a ticket, put its key in the commit message, for example
`CCG-42 Add motor cover`.

## Move it into the real Cover Compass Go repository

1. Copy `Dockerfile`, `.dockerignore`, `docker/`, `deploy/`, `platform/`, `scripts/`, `tests/` and
   `.github/`.
2. Add a `test` script to `package.json`. The rest of CI uses scripts you already have.
3. In `docker/nginx.conf`, delete the `/api/quotes` stand-in and route `/api` to the real backend.
4. Point the "quotes accepted" check at the action that matters most to your business.
5. Update the contract check in `scripts/staging-check.sh` to a real endpoint.

## After a rollback

Traffic is already safe. The `gitops` branch still names the bad image and Argo CD shows the app as
degraded until the next good release. Usually you fix the problem in a new pull request and let it
release. To clear the degraded state sooner, revert the last production commit on `gitops`:

```bash
git fetch origin gitops && git switch gitops
git log --oneline -- production     # find the bad commit
git revert <commit> && git push
```

## Good to know

- **No database check.** The slide lists migration checks in staging. This is a frontend with no
  database, so an API contract check runs there. `scripts/staging-check.sh` marks where a
  migration check belongs when a service with a database joins.
- **Signatures are checked twice:** by the pipeline before each GitOps commit, and by Kyverno when a
  pod starts. If you rename the repository, change the identity in both places.
- **Actions are pinned to a commit**, and Dependabot proposes updates every week.
- **One visitor stays on one version** during a canary, through a cookie. The 5 % is therefore 5 %
  of new visitors.

## Roadmap

| Step | Screenshot | Adds | Status |
| --- | --- | --- | --- |
| 1 | Auto-deployment | The pipeline in this repository | Built |
| 2 | Security by design | Hidden text removed from tickets, agent sandbox with an egress allowlist, signature checks in the cluster, a feature flag, runtime threat detection | Built |
| 3 | Quality and security gates | Semgrep, Gitleaks and Trivy on pull requests. The same scans, lint and tests before an agent's pull request. Still to come: CodeRabbit, SonarQube, dependency review, a preview environment per pull request with Playwright and OWASP ZAP | Started |
| 4 | Reference architecture | A stop button and a run log for agents. Still to come: Temporal workflows, OPA policy, event bus, Vault, OpenTelemetry, ClickHouse | Started |
| 5 | The agent team | The coder. Still to come: nine more agents, each with its own instructions, tools and permissions | Started |
| 6 | Control tower | A dashboard with every task and process, live stages and logs, the agent status, a form for new tasks, and links to resume or pause agents. Still to come: delivery metrics and cost | Started |
