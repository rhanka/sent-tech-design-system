<script lang="ts">
  import {
    AppChrome,
    Badge,
    Button,
    ChatCodeWorkspace,
    ChatMessage,
    ChatPermissionRequest,
    ChatQuestion,
    ChatSessionList,
    ChatTerminalOutput,
    ChatToolCall,
    AppHeader,
    IdentityButton,
    IdentityMenu,
    LanguageToggle,
    PERMISSION_LABELS_FR,
    type ChatMessageBlock,
    type ChatPermissionChoice,
    type ChatPermissionOutcome,
    type ChatPermissionPersistence,
    type ChatQuestionAction,
    type ChatQuestionField,
    type ChatQuestionIntent,
    type ChatQuestionOutcome,
    type ChatSessionGroup
  } from "@sentropic/design-system-svelte";
  import Enrolment from "./Enrolment.svelte";
  import { locale } from "$lib/locale.svelte";

  // ── Page chrome (bilingual). The demo content below is the Remote mockup
  //    the owner validates, so its labels stay in French on purpose.
  const copy = {
    fr: {
      stop: "Arrêter",
      stopAccessible: "Arrêter le contrôle à distance",
      stopped: "Contrôle à distance arrêté",
      demo: "Démo",
      account: "Compte",
      language: "Langue",
      setup: {
        title: "Aucun poste connecté",
        message: "Sur le poste à connecter, ouvrez un terminal interactif. Activez le contrôle à distance avec H2A_REMOTE_CONTROL=1, puis exécutez chaque commande séparément.",
        enrol: "1. Inscrire le poste",
        up: "2. Démarrer la connexion",
        warning: "Si le poste reste absent, demandez à votre administrateur de vérifier l’activation de votre accès. Vérifiez l’état avec",
        copyLabel: "Copier",
        copiedLabel: "Copié"
      },
      kicker: "Composant · Chat",
      status: "Expérimental",
      intro:
        "Mode code de la chat UI : appels d'outils, demandes d'autorisation, sorties terminal et sessions, composés dans le layout workspace du design system (AppShell). Même socle que le mode conversationnel de ChatThread.",
      seeThread: "Voir le mode conversationnel (ChatThread)",
      desktopTitle: "Bureau — sessions, conversation et terminal",
      desktopDesc:
        "Démo simulée. ChatCodeWorkspace en layout=\"embedded\" sous l'en-tête standard AppChrome (nom de l'application, langue, compte, arrêt d'urgence) : sessions, conversation et terminal. Sous 1200 px le terminal passe derrière son bouton ; sous 768 px, onglets Conversation / Terminal.",
      phoneTitle: "Téléphone — panneau latéral replié",
      phoneDesc:
        "Sous 768 px de large (mesurés sur le composant, pas sur la fenêtre), le panneau des sessions passe derrière un bouton dans la barre du haut. Echap ou la sélection d'une session le referme et rend le focus au bouton.",
      emptyTitle: "État vide — aucun poste connecté",
      emptyDesc: "Sans session, la zone principale affiche EmptyState et le composer est retiré.",
      blocksTitle: "Briques",
      toolTitle: "ChatToolCall — quatre statuts",
      permissionTitle: "ChatPermissionRequest",
      cliTitle: "Autorisations — choix fidèles à la CLI",
      cliDesc: "Chaque CLI fixe les choix de la demande en cours : le composant en garde l'ordre, le nombre, le libellé et l'effet, et renvoie le choiceId tel quel. Un choix réutilisable (tour, session, prochaines sessions, refus enregistré) ouvre d'abord un récapitulatif des conditions ; seule la confirmation explicite envoie la réponse.",
      geminiTitle: "Gemini CLI — quatre choix, deux durées pour le même type",
      codexTitle: "Codex — le troisième choix interrompt le tour",
      fallbackTitle: "Liste vide — réponse sur le poste, aucun bouton",
      outcomesTitle: "États après l'envoi — livraison et enregistrement séparés",
      reset: "Réinitialiser",
      terminalTitle: "ChatTerminalOutput — troncature",
      listTitle: "ChatSessionList",
      apiTitle: "API",
      prop: "Propriété",
      type: "Type",
      desc: "Description",
      a11yTitle: "Accessibilité",
      lastChoice: "Dernier choix émis",
      none: "aucun",
      questionsTitle: "Questions de la CLI — ChatQuestion",
      questionsDesc:
        "Un formulaire par question, rendu exactement comme la CLI le demande : champs et options dans leur ordre, identifiants opaques renvoyés tels quels, actions autorisées seulement. Rien n’est présélectionné sans valeur par défaut de la CLI. Une option « Toujours » est une réponse ordinaire, jamais une autorisation. Démo simulée : l’hôte passe à « en attente » puis « transmise ».",
      questionFormTitle: "Deux champs : choix simple et champ libre « Autre »",
      questionMultiTitle: "Choix multiple avec limites",
      questionFallbackTitle: "Repli — type de champ non pris en charge",
      lastAnswer: "Dernière intention émise",
      replay: "Rejouer",
      uncertain: "Simuler l’aléa"
    },
    en: {
      stop: "Stop control",
      stopAccessible: "Stop control of the remote session",
      stopped: "Remote control stopped",
      demo: "Demo",
      account: "Account",
      language: "Language",
      setup: {
        title: "No workstation connected",
        message: "Open an interactive terminal on the workstation. Enable remote control with H2A_REMOTE_CONTROL=1, then run each command separately.",
        enrol: "1. Enrol the workstation",
        up: "2. Start the connection",
        warning: "If the workstation is still missing, ask your administrator to confirm that access is provisioned. Check the status with",
        copyLabel: "Copy",
        copiedLabel: "Copied"
      },
      kicker: "Component · Chat",
      status: "Experimental",
      intro:
        "Code mode of the chat UI: tool calls, permission requests, terminal output and sessions, composed in the design-system workspace layout (AppShell). Same foundation as the conversational ChatThread mode.",
      seeThread: "See the conversational mode (ChatThread)",
      desktopTitle: "Desktop — sessions, conversation and terminal",
      desktopDesc:
        "Simulated demo. ChatCodeWorkspace with layout=\"embedded\" under the standard AppChrome header (app name, language, account, emergency stop): sessions, conversation and terminal. Below 1200 px the terminal folds behind its toggle; below 768 px, Conversation / Terminal tabs.",
      phoneTitle: "Phone — side pane collapsed",
      phoneDesc:
        "Below 768 px wide (measured on the component, not the window), the session pane moves behind a top-bar toggle. Escape or selecting a session closes it and returns focus to the toggle.",
      emptyTitle: "Empty state — no machine connected",
      emptyDesc: "Without sessions, the main area renders EmptyState and the composer is removed.",
      blocksTitle: "Building blocks",
      toolTitle: "ChatToolCall — four statuses",
      permissionTitle: "ChatPermissionRequest",
      cliTitle: "Permissions — CLI-faithful choices",
      cliDesc: "Each CLI sets the choices of the current request: the component keeps their order, count, label and effect, and emits the choiceId unchanged. A reusable choice (turn, session, future sessions, recorded denial) first opens a terms review; only an explicit confirm sends the answer.",
      geminiTitle: "Gemini CLI — four choices, two lifetimes for the same kind",
      codexTitle: "Codex — the third choice interrupts the turn",
      fallbackTitle: "Empty list — answer on the device, no button",
      outcomesTitle: "After sending — delivery and persistence kept apart",
      reset: "Reset",
      terminalTitle: "ChatTerminalOutput — truncation",
      listTitle: "ChatSessionList",
      apiTitle: "API",
      prop: "Property",
      type: "Type",
      desc: "Description",
      a11yTitle: "Accessibility",
      lastChoice: "Last emitted choice",
      none: "none",
      questionsTitle: "CLI questions — ChatQuestion",
      questionsDesc:
        "One form per question, rendered exactly as the CLI asks: fields and options in their order, opaque ids echoed unchanged, authorized actions only. Nothing is preselected without a CLI default. An \"Always\" option is an ordinary answer, never a permission. Simulated demo: the host moves to pending, then delivered.",
      questionFormTitle: "Two fields: single choice and a free-text \"Other\" field",
      questionMultiTitle: "Multiple choice with limits",
      questionFallbackTitle: "Fallback — unsupported field type",
      lastAnswer: "Last emitted intent",
      replay: "Replay",
      uncertain: "Simulate risk"
    }
  } as const;
  const text = () => copy[locale.value];

  // ── Demo data (Remote mockup, French labels live here only) ──────────────
  const statusLabels = { working: "au travail", blocked: "bloquée", waiting: "en attente" };
  const agentLabels = { claude: "claude", codex: "codex", gemini: "gemini" };
  const toolStatusLabels = { pending: "En attente", running: "En cours", completed: "Terminé", failed: "Échec" };
  const permissionLabels = {
    title: "Autorisation demandée",
    toolLabel: "Outil",
    resolvedLabel: "Décision",
    choicesLabel: "Choix d'autorisation",
    pendingLabel: "En attente de confirmation",
    expiredLabel: "Demande expirée"
  };
  const terminalLabels = {
    label: "Sortie du terminal",
    runningLabel: "En cours",
    exitLabel: "Code",
    showMoreLabel: "Afficher plus",
    showLessLabel: "Afficher moins",
    copyLabel: "Copier la sortie",
    copiedLabel: "Copié"
  };
  const permissionChoices = $derived([
    { value: "allow-once", label: locale.value === "fr" ? "Autoriser une fois" : "Allow once", variant: "primary" as const },
    { value: "allow-always", label: locale.value === "fr" ? "Toujours autoriser" : "Always allow", variant: "secondary" as const },
    { value: "deny", label: locale.value === "fr" ? "Refuser" : "Deny", variant: "ghost" as const }
  ]);
  let stopped = $state(false);

  const groups: ChatSessionGroup[] = [
    {
      id: "poste-atelier",
      label: "atelier-linux",
      description: "en ligne",
      tone: "success",
      sessions: [
        { id: "s-login", title: "Corriger le test de connexion", agent: "claude", status: "blocked", relativeTime: "il y a 1 min" },
        { id: "s-pg", title: "Migration Postgres 16", agent: "codex", status: "working", relativeTime: "il y a 3 min" },
        { id: "s-notes", title: "Notes de version 0.75", agent: "gemini", status: "waiting", relativeTime: "il y a 25 min" }
      ]
    },
    {
      id: "poste-ci",
      label: "ci-runner-02",
      description: "en ligne",
      tone: "success",
      sessions: [
        { id: "s-audit", title: "Audit des dépendances", agent: "claude", status: "working", relativeTime: "il y a 8 min" }
      ]
    },
    {
      id: "poste-mac",
      label: "mac-studio",
      description: "en veille",
      tone: "neutral",
      sessions: [
        { id: "s-home", title: "Refonte de l'écran d'accueil", agent: "gemini", status: "waiting", relativeTime: "hier" }
      ]
    }
  ];

  const failingRun = [
    "> app@0.75.0 test",
    "> vitest run src/lib/auth",
    "",
    " RUN  v4.1.11 /srv/app",
    "",
    " ✓ src/lib/auth/token.test.ts (6 tests) 41ms",
    " ✓ src/lib/auth/password.test.ts (4 tests) 18ms",
    " ✗ src/lib/auth/login.test.ts (5 tests | 1 failed) 77ms",
    "   × refreshes an expired session before redirecting",
    "     AssertionError: expected 401 to be 200",
    "      ❯ src/lib/auth/login.test.ts:48:31",
    "     46|   const response = await login(expiredSession);",
    "     47|",
    "     48|   expect(response.status).toBe(200);",
    "       |                           ^",
    "     49| });",
    "",
    " Test Files  1 failed | 2 passed (3)",
    "      Tests  1 failed | 14 passed (15)",
    "   Duration  1.42s"
  ].join("\n");

  const patch = [
    "export async function login(session: Session) {",
    "  if (isExpired(session.token)) session = await refresh(session);",
    "  return api.post(\"/login\", { token: session.token });",
    "}"
  ].join("\n");

  // "Tool running then completed": the test run starts running and completes.
  let runStatus = $state<"running" | "completed">("running");
  let runDuration = $state<number | undefined>(undefined);
  $effect(() => {
    const timer = setTimeout(() => {
      runStatus = "completed";
      runDuration = 4200;
    }, 2500);
    return () => clearTimeout(timer);
  });
  function replayRun() {
    runStatus = "running";
    runDuration = undefined;
    setTimeout(() => {
      runStatus = "completed";
      runDuration = 4200;
    }, 2500);
  }

  type DemoMessage = {
    id: string;
    role: "user" | "assistant" | "system";
    status?: "pending" | "processing" | "completed" | "failed";
    blocks: ChatMessageBlock[];
  };

  let permissionPending = $state(false);
  let permissionValue = $state<string | undefined>(undefined);
  let lastChoice = $state<string | undefined>(undefined);
  let extraMessages = $state<DemoMessage[]>([]);

  const loginConversation = $derived<DemoMessage[]>([
    {
      id: "m1",
      role: "user",
      blocks: [{ type: "text", text: "Le test de connexion échoue sur feat/login. Trouve la cause et corrige-la." }]
    },
    {
      id: "m2",
      role: "assistant",
      blocks: [
        { type: "text", text: "Je lis le test en échec puis je relance la suite d'authentification." },
        {
          type: "tool-call",
          toolCallId: "t-read",
          toolName: "Read",
          status: "completed",
          summary: "src/lib/auth/login.test.ts",
          args: { path: "src/lib/auth/login.test.ts" },
          result: "62 lignes lues",
          duration: 120
        },
        {
          type: "tool-call",
          toolCallId: "t-test",
          toolName: "Bash",
          status: runStatus,
          summary: "npm test -- src/lib/auth",
          args: { command: "npm test -- src/lib/auth" },
          duration: runDuration
        },
        { type: "terminal", command: "npm test -- src/lib/auth", output: failingRun, exitCode: 1, maxLines: 5 }
      ]
    },
    {
      id: "m3",
      role: "assistant",
      blocks: [
        { type: "text", text: "Cause : le jeton expiré est renvoyé tel quel au lieu d'être rafraîchi. Correctif :" },
        { type: "code", code: patch, language: "ts" }
      ]
    },
    {
      id: "m4",
      role: "assistant",
      status: "failed",
      blocks: [
        {
          type: "tool-call",
          toolCallId: "t-edit",
          toolName: "Edit",
          status: "failed",
          summary: "src/lib/auth/session.ts",
          args: { path: "src/lib/auth/session.ts", oldString: "return session;", newString: "return refresh(session);" },
          result: "EACCES: permission denied, open 'src/lib/auth/session.ts'",
          duration: 35,
          expanded: false
        },
        { type: "text", text: "Le fichier est en lecture seule pour l'agent : il me faut l'autorisation d'en changer les droits." }
      ]
    },
    {
      id: "m5",
      role: "assistant",
      blocks: [
        {
          type: "permission",
          toolCallId: "t-chmod",
          approvalId: "approve-chmod",
          controlled: true,
          pending: permissionPending,
          disabled: stopped,
          toolName: "Bash",
          reason: "Rendre le fichier modifiable pour appliquer le correctif.",
          detail: "chmod u+w src/lib/auth/session.ts",
          choices: permissionChoices,
          value: permissionValue
        }
      ]
    },
    ...extraMessages
  ]);

  const otherConversation: DemoMessage[] = [
    { id: "o1", role: "user", blocks: [{ type: "text", text: "Continue la tâche en cours." }] },
    {
      id: "o2",
      role: "assistant",
      blocks: [
        { type: "text", text: "Je reprends là où je m'étais arrêté." },
        { type: "tool-call", toolCallId: "o-t", toolName: "Bash", status: "running", summary: "npm run build", args: { command: "npm run build" } }
      ]
    }
  ];

  let activeId = $state<string | undefined>("s-login");
  let phoneActiveId = $state<string | undefined>("s-login");
  let composerValue = $state("");

  const conversationFor = (id: string | undefined) => (id === "s-login" ? loginConversation : otherConversation);

  async function onPermission(toolCallId: string, value: string) {
    if (toolCallId !== "t-chmod" || permissionPending || permissionValue) return;
    lastChoice = value;
    permissionPending = true;
    await new Promise(resolve => setTimeout(resolve, 650));
    permissionPending = false;
    if (stopped) return;
    permissionValue = value;
    if (value !== "deny") {
      extraMessages = [
        ...extraMessages,
        {
          id: `x-${extraMessages.length}`,
          role: "assistant",
          blocks: [
            { type: "terminal", command: "chmod u+w src/lib/auth/session.ts && npm test -- src/lib/auth", output: " Test Files  3 passed (3)\n      Tests  15 passed (15)", exitCode: 0 }
          ]
        }
      ];
    }
  }

  function onSubmit(payload: { message: string }) {
    extraMessages = [
      ...extraMessages,
      { id: `u-${extraMessages.length}`, role: "user", blocks: [{ type: "text", text: payload.message }] }
    ];
  }

  function systemNote(text: string) {
    extraMessages = [...extraMessages, { id: `s-${extraMessages.length}`, role: "system", blocks: [{ type: "text", text }] }];
  }

  // Simulated control lease: the host flips the action only after its reply.
  let controlling = $state(false);
  let controlBusy = $state(false);
  async function onTakeOver(_session: unknown, intent?: { action: "take" | "release" }) {
    controlBusy = true;
    await new Promise(resolve => setTimeout(resolve, 600));
    controlBusy = false;
    controlling = intent?.action !== "release";
    systemNote(controlling ? "Vous avez pris la main sur cette session." : "Vous avez rendu la main.");
  }

  // Owner header: app name, language, account and the emergency stop.
  function stopAllRemote() {
    stopped = true;
    controlling = false;
    systemNote("Contrôle à distance arrêté sur tous les postes (démo).");
  }
  const pendingCount = $derived(permissionValue || permissionPending ? 0 : 1);
  const xtermLines = "$ npm test -- src/lib/auth\n ✗ src/lib/auth/login.test.ts (5 tests | 1 failed)\n$ ▌";

  // ── Building-block demos ────────────────────────────────────────────────
  let soloPermission = $state<string | undefined>(undefined);

  // CLI-faithful permission demos. Labels are the CLI's own (French Remote mockup).
  const cliLabels = $derived(locale.value === "fr" ? PERMISSION_LABELS_FR : undefined);
  const geminiChoices: ChatPermissionChoice[] = [
    { choiceId: "c1", label: "Autoriser pour cette session", effect: "allow", lifetime: "session",
      scope: "Cette commande", subjects: ["git status"], destination: "Mémoire de la session Gemini" },
    { choiceId: "c2", label: "Autoriser pour les prochaines sessions", effect: "allow", lifetime: "persistent",
      scope: "Préfixe de commande", subjects: ["git"], destination: "~/.gemini/policies/auto-saved.toml",
      account: "atelier · utilisateur alex", affects: "Aucune autre demande en attente" },
    { choiceId: "c3", label: "Autoriser une fois", effect: "allow", lifetime: "once" },
    { choiceId: "c4", label: "Refuser", effect: "deny", lifetime: "once" }
  ];
  const codexChoices: ChatPermissionChoice[] = [
    { choiceId: "accept", label: "Autoriser une fois", effect: "allow", lifetime: "once" },
    { choiceId: "decline", label: "Refuser et continuer", effect: "deny", lifetime: "once" },
    { choiceId: "cancel", label: "Refuser et interrompre le tour", effect: "interrupt", lifetime: "once" }
  ];
  type CliDemo = { value?: string; outcome?: ChatPermissionOutcome; persistence?: ChatPermissionPersistence };
  let gemini = $state<CliDemo>({});
  let codex = $state<CliDemo>({});
  function answer(target: "gemini" | "codex", choice: ChatPermissionChoice & { value: string }) {
    const set = (next: CliDemo) => (target === "gemini" ? (gemini = next) : (codex = next));
    // Simulated host: HTTP 202 first, then the delivery and, separately, the verified save.
    set({ outcome: "pending" });
    setTimeout(() => set({
      value: choice.value, outcome: "applied",
      persistence: choice.lifetime === "persistent" ? "saved" : "not_applicable"
    }), 900);
  }
  let listActive = $state<string | undefined>("s-pg");

  // ── Question demo (simulated host: pending, then applied or uncertain) ──
  const fr = () => locale.value === "fr";
  const questionFields = $derived<ChatQuestionField[]>([
    {
      fieldId: "suite", type: "single-choice", header: fr() ? "Tests" : "Tests", required: true,
      prompt: fr() ? "Quelle suite lancer ?" : "Which suite should run?",
      options: [
        { optionId: "o-unit", label: fr() ? "Unitaires" : "Unit" },
        { optionId: "o-e2e", label: fr() ? "Bout en bout" : "End to end", description: fr() ? "Environ 6 minutes" : "About 6 minutes" },
        { optionId: "o-always", label: fr() ? "Toujours les deux" : "Always both" }
      ]
    },
    { fieldId: "other", type: "text", prompt: fr() ? "Autre" : "Other", maxLength: 80,
      description: fr() ? "Précise une autre suite si besoin." : "Name another suite if needed." }
  ]);
  const multiFields = $derived<ChatQuestionField[]>([
    {
      fieldId: "targets", type: "multiple-choice", required: true, minSelected: 1, maxSelected: 2,
      prompt: fr() ? "Quels paquets publier ? (2 au plus)" : "Which packages should be published? (2 at most)",
      options: [
        { optionId: "p-svelte", label: "components-svelte" },
        { optionId: "p-elements", label: "elements" },
        { optionId: "p-themes", label: "themes" }
      ]
    }
  ]);
  const fallbackFields: ChatQuestionField[] = [{ fieldId: "when", type: "date", prompt: "Quand relancer ?" }];
  const questionActions = $derived<ChatQuestionAction[]>([
    { actionId: "a-cancel", kind: "cancel", label: fr() ? "Annuler" : "Cancel" },
    { actionId: "a-submit", kind: "submit", label: fr() ? "Envoyer" : "Send" }
  ]);
  let questionRevision = $state(1);
  let questionPending = $state(false);
  let questionOutcome = $state<ChatQuestionOutcome | undefined>(undefined);
  let lastAnswer = $state<ChatQuestionIntent | undefined>(undefined);
  let simulateUncertain = $state(false);
  function answerQuestion(intent: ChatQuestionIntent) {
    lastAnswer = intent;
    questionPending = true;
    setTimeout(() => {
      questionPending = false;
      questionOutcome = simulateUncertain ? "uncertain" : "applied";
    }, 700);
  }
  function replayQuestion() {
    questionRevision += 1;
    questionPending = false;
    questionOutcome = undefined;
  }
  const longOutput = Array.from({ length: 40 }, (_, i) => `[build] étape ${i + 1}/40 terminée`).join("\n");
</script>

{#snippet conversation(id: string | undefined)}
  {#each conversationFor(id) as message (message.id)}
    <ChatMessage
      role={message.role}
      status={message.status}
      variant="code"
      blocks={message.blocks}
      toolCallStatusLabels={toolStatusLabels}
      {permissionLabels}
      {terminalLabels}
      copyLabels={{ copyLabel: "Copier", copiedLabel: "Copié" }}
      onpermission={onPermission}
    />
  {/each}
{/snippet}

{#snippet desktopThread()}{@render conversation(activeId)}{/snippet}
{#snippet phoneThread()}{@render conversation(phoneActiveId)}{/snippet}

{#snippet xterm()}
  <pre class="chat-code-xterm">{xtermLines}</pre>
{/snippet}

{#snippet ownerIdentity()}
  <IdentityMenu user={{ displayName: "Alex Martin" }} isAuthenticated compact />
{/snippet}

{#snippet ownerActions()}
  {#if stopped}
    <span role="status">{text().stopped}</span>
  {:else}
    <Button variant="danger" size="sm" aria-label={text().stopAccessible} onclick={stopAllRemote}>{text().stop}</Button>
  {/if}
{/snippet}

{#snippet appHeader()}
  <AppHeader layout="reader" readerProfile="medium" brandName="H2A Remote" productName={text().demo} brandHref="#desktop">
    {#snippet readerContent()}
      <div class="remote-stop">
        {#if stopped}
          <span role="status">{text().stopped}</span>
        {:else}
          <Button variant="danger" size="sm" aria-label={text().stopAccessible} onclick={() => (stopped = true)}>{text().stop}</Button>
        {/if}
      </div>
    {/snippet}
    {#snippet actions()}
      <LanguageToggle locale={locale.value} label={text().language} onLocaleChange={(next) => (locale.value = next)} />
      <IdentityButton mode="menu" authState="authenticated" user={{ name: "Alex Martin" }}
        accountLabel={text().account} menu={[{ label: "Alex Martin · " + text().demo, href: "#desktop" }]} />
    {/snippet}
  </AppHeader>
{/snippet}

{#snippet noMachine()}
  {@const setup = text().setup}
  <Enrolment
    title={setup.title}
    message={setup.message}
    commands={[
      { label: setup.enrol, code: "h2a remote enrol --confirm enrol" },
      { label: setup.up, code: "h2a remote up --confirm up" }
    ]}
    warning={setup.warning}
    status="h2a remote status"
    copyLabel={setup.copyLabel}
    copiedLabel={setup.copiedLabel}
  />
{/snippet}

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">{text().kicker}</p>
    <div class="docs-hero-title">
      <h1>Chat — code mode</h1>
      <Badge tone="warning">{text().status}</Badge>
    </div>
    <p>{text().intro}</p>
    <p><a href="/components/chat-thread">{text().seeThread}</a></p>
  </section>

  <section class="docs-section" id="desktop">
    <h2>{text().desktopTitle}</h2>
    <p class="chat-code-desc">{text().desktopDesc}</p>
    <div class="chat-code-frame chat-code-frame--desktop chat-code-app" data-demo="desktop">
      <AppChrome
        brandName="H2A Remote"
        productName={text().demo}
        brandHref="#desktop"
        locale={locale.value}
        onLocaleChange={(next) => (locale.value = next)}
        localeLabel={text().language}
        identity={ownerIdentity}
        extraSelectors={ownerActions}
      />
      <ChatCodeWorkspace
        layout="embedded"
        mainId="main-panel"
        class="chat-code-app__workspace"
        terminal={xterm}
        {pendingCount}
        sessionActionKind={controlling ? "release" : "take"}
        sessionActionBusy={controlBusy}
        labels={{ terminal: "Terminal", showTerminal: "Afficher le terminal", hideTerminal: "Masquer le terminal", conversation: "Conversation", panes: "Vues de la session", pending: "{count} en attente" }}
        title="Sessions"
        {groups}
        bind:activeId
        bind:composerValue
        {statusLabels}
        {agentLabels}
        sessionsLabel="Sessions"
        threadLabel="Conversation de la session"
        sessionActionLabel={stopped ? undefined : controlling ? "Rendre la main" : "Prendre la main"}
        composerDisabled={stopped}
        composerPreserveWhitespace
        openSessionsLabel="Afficher les sessions"
        closeSessionsLabel="Masquer les sessions"
        composerPlaceholder="Envoyer une instruction à l'agent…"
        composerSendLabel="Envoyer"
        composerInputLabel="Instruction pour l'agent"
        onsessionaction={onTakeOver}
        onsubmit={onSubmit}
        children={desktopThread}
      />
    </div>
    <p class="chat-code-meta">
      {text().lastChoice} : <code>{lastChoice ?? text().none}</code>
      <Button variant="ghost" size="sm" onclick={replayRun}>Rejouer l'appel</Button>
    </p>
  </section>

  <section class="docs-section" id="phone">
    <h2>{text().phoneTitle}</h2>
    <p class="chat-code-desc">{text().phoneDesc}</p>
    <div class="docs-example chat-code-frame chat-code-frame--phone" data-demo="phone">
      <ChatCodeWorkspace
        {appHeader}
        {groups}
        bind:activeId={phoneActiveId}
        {statusLabels}
        {agentLabels}
        terminal={xterm}
        {pendingCount}
        labels={{ terminal: "Terminal", conversation: "Conversation", panes: "Vues de la session (téléphone)", pending: "{count} en attente" }}
        sessionsLabel="Sessions (téléphone)"
        threadLabel="Conversation de la session (téléphone)"
        sessionActionLabel={stopped ? undefined : "Prendre la main"}
        composerDisabled={stopped}
        composerPreserveWhitespace
        openSessionsLabel="Afficher les sessions"
        closeSessionsLabel="Masquer les sessions"
        composerPlaceholder="Envoyer une instruction…"
        composerSendLabel="Envoyer"
        composerInputLabel="Instruction pour l'agent (téléphone)"
        onsessionaction={onTakeOver}
        onsubmit={onSubmit}
        children={phoneThread}
      />
    </div>
  </section>

  <section class="docs-section" id="empty">
    <h2>{text().emptyTitle}</h2>
    <p class="chat-code-desc">{text().emptyDesc}</p>
    <div class="docs-example chat-code-frame chat-code-frame--empty" data-demo="empty">
      <ChatCodeWorkspace
        {appHeader}
        title="Sessions"
        groups={[]}
        sessionsLabel="Sessions (vide)"
        sessionListEmptyLabel="Aucun poste"
        openSessionsLabel="Afficher les sessions"
        closeSessionsLabel="Masquer les sessions"
        empty={noMachine}
      />
    </div>
  </section>

  <section class="docs-section" id="blocks">
    <h2>{text().blocksTitle}</h2>

    <h3>{text().toolTitle}</h3>
    <div class="chat-code-stack">
      <ChatToolCall toolName="Glob" summary="src/**/*.test.ts" status="pending" statusLabels={toolStatusLabels} copyLabel="Copier" copiedLabel="Copié" />
      <ChatToolCall toolName="Bash" summary="npm run build" status="running" statusLabels={toolStatusLabels} copyLabel="Copier" copiedLabel="Copié" args={{ command: "npm run build" }} />
      <ChatToolCall toolName="Read" summary="package.json" status="completed" duration={95} statusLabels={toolStatusLabels} copyLabel="Copier" copiedLabel="Copié" args={{ path: "package.json" }} result={'{ "name": "app", "version": "0.75.0" }'} />
      <ChatToolCall toolName="WebFetch" summary="https://example.invalid" status="failed" duration={30000} statusLabels={toolStatusLabels} copyLabel="Copier" copiedLabel="Copié" args={{ url: "https://example.invalid" }} result="getaddrinfo ENOTFOUND example.invalid" />
    </div>

    <h3>{text().permissionTitle}</h3>
    <div class="chat-code-stack">
      <ChatPermissionRequest
        {...permissionLabels}
        toolName="Write"
        reason="Créer le fichier de migration."
        detail="db/migrations/0042_add_sessions.sql"
        choices={permissionChoices}
        toolCallId="t-migration"
        approvalId="approve-migration"
        controlled
        value={soloPermission}
        onchoose={(value) => (soloPermission = value)}
      />
      <Button variant="ghost" size="sm" onclick={() => (soloPermission = undefined)}>Réinitialiser</Button>
    </div>

    <h3>{text().cliTitle}</h3>
    <p class="chat-code-desc">{text().cliDesc}</p>
    <h4>{text().geminiTitle}</h4>
    <div class="chat-code-stack">
      <ChatPermissionRequest
        labels={cliLabels}
        toolName="run_shell_command"
        operation="Exécuter une commande shell"
        detail="git status"
        target="~/src/sentropic"
        device="atelier"
        session="gemini · sentropic"
        choices={geminiChoices}
        toolCallId="t-gemini"
        approvalId="approve-gemini"
        offerRevision="rev-1"
        value={gemini.value}
        outcome={gemini.outcome}
        persistence={gemini.persistence}
        onchoose={(_value, choice) => answer("gemini", choice)}
      />
      <Button variant="ghost" size="sm" onclick={() => (gemini = {})}>{text().reset}</Button>
    </div>
    <h4>{text().codexTitle}</h4>
    <div class="chat-code-stack">
      <ChatPermissionRequest
        labels={cliLabels}
        toolName="shell"
        operation="Exécuter une commande"
        detail="npm publish --dry-run"
        choices={codexChoices}
        toolCallId="t-codex"
        approvalId="approve-codex"
        offerRevision="rev-1"
        value={codex.value}
        outcome={codex.outcome}
        persistence={codex.persistence}
        onchoose={(_value, choice) => answer("codex", choice)}
      />
      <Button variant="ghost" size="sm" onclick={() => (codex = {})}>{text().reset}</Button>
    </div>
    <h4>{text().fallbackTitle}</h4>
    <div class="chat-code-stack">
      <ChatPermissionRequest
        labels={cliLabels}
        toolName="edit"
        detail="src/lib/auth/session.ts"
        choices={[]}
        toolCallId="t-empty"
        approvalId="approve-empty"
        onchoose={() => {}}
      />
    </div>
    <h4>{text().outcomesTitle}</h4>
    <div class="chat-code-stack">
      <ChatPermissionRequest labels={cliLabels} toolName="run_shell_command" detail="git status" choices={geminiChoices}
        device="atelier" toolCallId="t-o1" approvalId="o1" outcome="pending" onchoose={() => {}} />
      <ChatPermissionRequest labels={cliLabels} toolName="run_shell_command" detail="git status" choices={geminiChoices}
        device="atelier" toolCallId="t-o2" approvalId="o2" value="c2" outcome="applied" persistence="saved" />
      <ChatPermissionRequest labels={cliLabels} toolName="run_shell_command" detail="git status" choices={geminiChoices}
        device="atelier" toolCallId="t-o3" approvalId="o3" value="c2" outcome="applied" persistence="uncertain" />
      <ChatPermissionRequest labels={cliLabels} toolName="shell" detail="npm publish --dry-run" choices={codexChoices}
        toolCallId="t-o4" approvalId="o4" outcome="denied" />
      <ChatPermissionRequest labels={cliLabels} toolName="shell" detail="npm publish --dry-run" choices={codexChoices}
        toolCallId="t-o5" approvalId="o5" outcome="uncertain" />
    </div>

    <h3>{text().terminalTitle}</h3>
    <div class="chat-code-stack">
      <ChatTerminalOutput {...terminalLabels} command="npm run build" output={longOutput} exitCode={0} maxLines={6} />
    </div>

    <h3>{text().listTitle}</h3>
    <div class="chat-code-list">
      <ChatSessionList {groups} bind:activeId={listActive} {statusLabels} {agentLabels} label="Sessions (exemple)" />
    </div>
  </section>

  <section class="docs-section" id="questions">
    <h2>{text().questionsTitle}</h2>
    <p class="chat-code-desc">{text().questionsDesc}</p>

    <h3>{text().questionFormTitle}</h3>
    <div class="chat-code-stack">
      <ChatQuestion
        questionId="q-suite"
        offerRevision={`r${questionRevision}`}
        isBlocking
        locale={locale.value}
        fields={questionFields}
        actions={questionActions}
        pending={questionPending}
        outcome={questionOutcome}
        onanswer={answerQuestion}
      />
      <p class="chat-code-desc">{text().lastAnswer}{fr() ? " :" : ":"} <code>{lastAnswer ? JSON.stringify(lastAnswer) : text().none}</code></p>
      <div class="chat-code-actions">
        <Button variant="ghost" size="sm" onclick={replayQuestion}>{text().replay}</Button>
        <Button variant="ghost" size="sm" aria-label={fr() ? "Simuler l’aléa de livraison" : "Simulate risk of uncertain delivery"} onclick={() => (simulateUncertain = !simulateUncertain)} aria-pressed={simulateUncertain}>
          {text().uncertain}
        </Button>
      </div>
    </div>

    <h3>{text().questionMultiTitle}</h3>
    <div class="chat-code-stack">
      <ChatQuestion
        questionId="q-publish"
        offerRevision="r1"
        locale={locale.value}
        fields={multiFields}
        actions={questionActions}
        onanswer={(intent) => (lastAnswer = intent)}
      />
    </div>

    <h3>{text().questionFallbackTitle}</h3>
    <div class="chat-code-stack">
      <ChatQuestion
        questionId="q-date"
        isBlocking
        locale={locale.value}
        fields={fallbackFields}
        actions={questionActions}
        onanswer={(intent) => (lastAnswer = intent)}
      />
    </div>
  </section>

  <section class="docs-section" id="api">
    <h2>{text().apiTitle}</h2>

    <h3>ChatToolCall</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>toolName</code></td><td><code>string</code></td><td>Tool name (required).</td></tr>
        <tr><td><code>status</code></td><td><code>"pending" | "running" | "completed" | "failed" | "processing"</code></td><td>Status Tag. <code>processing</code> (contract) maps to running.</td></tr>
        <tr><td><code>summary</code>, <code>duration</code></td><td><code>string</code>, <code>string | number</code></td><td>One-line context; duration in ms or preformatted.</td></tr>
        <tr><td><code>args</code>, <code>result</code></td><td><code>unknown</code></td><td>Rendered in CodeSnippet (objects as JSON).</td></tr>
        <tr><td><code>expanded</code></td><td><code>boolean</code> (bindable)</td><td>Defaults to collapsed once completed. <code>ontoggle(expanded)</code>.</td></tr>
        <tr><td><code>statusLabels</code>, <code>argsLabel</code>, <code>resultLabel</code>…</td><td><code>string</code></td><td>Every visible string is a prop.</td></tr>
      </tbody>
    </table>

    <p><code>truncated</code> flags missing tool or terminal output even after expansion.</p>

    <h3>ChatPermissionRequest</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>toolName</code>, <code>reason</code>, <code>detail</code></td><td><code>string</code></td><td>Tool, short reason, exact command.</td></tr>
        <tr><td><code>choices</code></td><td><code>ChatPermissionChoice[]</code> or legacy <code>string[]</code></td><td>Ordered <code>approval_required.choices[]</code>: <code>{"{ choiceId, label, effect, lifetime, scope?, subjects?, account?, destination?, affects? }"}</code>. Order, count, CLI label and effect are kept; the DS label table only fills a missing label.</td></tr>
        <tr><td><code>device</code>, <code>session</code>, <code>operation</code>, <code>target</code>, <code>offerRevision</code></td><td><code>string</code></td><td>Shown in the terms review of a reusable choice. A new revision cancels an open review.</td></tr>
        <tr><td><code>fallbackReason</code></td><td><code>string</code></td><td>Leaves the whole request on the device. Missing choices, detail, scope, destination or responder do the same: read-only reason, "Answer on the device", no button.</td></tr>
        <tr><td><code>outcome</code>, <code>persistence</code></td><td><code>"pending" | "applied" | "denied" | "uncertain"</code>, <code>"saved" | "not_saved" | "uncertain" | "not_applicable"</code></td><td>Delivery after HTTP 202, and what the CLI actually saved. "Rule saved" only for <code>saved</code>.</td></tr>
        <tr><td><code>labels</code>, <code>onreview</code></td><td><code>Partial&lt;ChatPermissionLabels&gt;</code>, <code>(intent) =&gt; void</code></td><td>English by default; <code>PERMISSION_LABELS_FR</code> is exported. <code>onreview</code> reports review open or cancel, never an answer.</td></tr>
        <tr><td><code>value</code></td><td><code>string</code></td><td>Only set after host confirmation.</td></tr>
        <tr><td><code>onchoose</code></td><td><code>(value, choice, intent) =&gt; void</code></td><td>Intent carries approvalId, toolCallId, value (= choiceId), offerRevision and <code>reviewed</code> after a confirmed review.</td></tr>
        <tr><td><code>approvalId</code>, <code>toolCallId</code>, <code>scope</code></td><td><code>string</code></td><td>Both IDs are required to answer. Scope is optional.</td></tr>
        <tr><td><code>pending</code>, <code>disabled</code>, <code>error</code>, <code>expiresAt</code></td><td>boolean flags, message, ISO time or epoch ms</td><td>Keep the request locked while pending. Report a refusal through error.</td></tr>
      </tbody>
    </table>

    <h3>ChatQuestion</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>fields</code></td><td><code>ChatQuestionField[]</code></td><td>Ordered fields: <code>single-choice</code>, <code>multiple-choice</code> or <code>text</code>, with opaque <code>fieldId</code>, ordered <code>options</code> (opaque <code>optionId</code>), <code>required</code>, <code>minSelected</code>/<code>maxSelected</code>, <code>minLength</code>/<code>maxLength</code> and an optional CLI <code>default</code>.</td></tr>
        <tr><td><code>actions</code></td><td><code>ChatQuestionAction[]</code></td><td>Exactly one <code>submit</code>, plus any <code>cancel</code>, <code>decline</code> or <code>skip</code> the CLI authorizes.</td></tr>
        <tr><td><code>onanswer</code></td><td><code>(intent) =&gt; void</code></td><td><code>{"{ questionId, offerRevision?, actionId, kind, answers? }"}</code>. Submit carries ordered <code>{"{ fieldId, type: \"selection\", optionIds }"}</code> or <code>{"{ fieldId, type: \"text\", text }"}</code>; other actions carry no answers.</td></tr>
        <tr><td><code>questionId</code>, <code>offerRevision</code>, <code>isBlocking</code></td><td><code>string</code>, <code>string</code>, <code>boolean</code></td><td>Without <code>questionId</code> the form stays inert. A new revision restarts from the CLI defaults.</td></tr>
        <tr><td><code>pending</code>, <code>outcome</code>, <code>error</code>, <code>expiresAt</code></td><td><code>boolean</code>, <code>"applied" | "uncertain"</code>, <code>string</code>, ISO time or epoch ms</td><td>The form locks after one intent until the host answers. A refusal through <code>error</code> re-enables it.</td></tr>
        <tr><td><code>unavailableReason</code>, <code>locale</code>, <code>labels</code></td><td><code>string</code>, <code>"en" | "fr"</code>, <code>ChatQuestionLabelOverrides</code></td><td>Unsupported fields, actions, ids or defaults, or a host reason, show a read-only reason and "Answer on the device" with no input.</td></tr>
      </tbody>
    </table>

    <h3>ChatTerminalOutput</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>output</code>, <code>command</code>, <code>prompt</code></td><td><code>string</code></td><td>Output, command line and prompt glyph.</td></tr>
        <tr><td><code>exitCode</code></td><td><code>number | null | undefined</code></td><td>undefined = running, 0 = success, other = failure, null = hidden.</td></tr>
        <tr><td><code>maxLines</code>, <code>expanded</code></td><td><code>number</code>, <code>boolean</code> (bindable)</td><td>Truncation with show more / show less.</td></tr>
        <tr><td><code>copyable</code></td><td><code>boolean</code></td><td>Copy button (command + output).</td></tr>
      </tbody>
    </table>

    <h3>ChatSessionList</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>groups</code> / <code>sessions</code></td><td><code>ChatSessionGroup[]</code> / <code>ChatSession[]</code></td><td>Sessions grouped (by machine) or flat.</td></tr>
        <tr><td><code>activeId</code></td><td><code>string</code> (bindable)</td><td>With <code>controlled</code>, <code>onselect(id, session)</code> requests a change and the host sets the selected session.</td></tr>
        <tr><td><code>statusLabels</code>, <code>statusTones</code>, <code>agentLabels</code></td><td><code>Record&lt;string, …&gt;</code></td><td>Generic status and agent vocabulary.</td></tr>
      </tbody>
    </table>

    <h3>ChatCodeWorkspace</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>groups</code>, <code>activeId</code>, <code>onselect</code></td><td>—</td><td>Forwarded to ChatSessionList.</td></tr>
        <tr><td><code>layout</code>, <code>mainId</code></td><td><code>"standalone" | "embedded"</code>, <code>string</code></td><td>Embedded drops the frame under a host AppChrome; one navigation, one named main.</td></tr>
        <tr><td><code>sessionActionLabel</code>, <code>sessionActionKind</code>, <code>sessionActionDisabled</code>, <code>sessionActionBusy</code></td><td><code>string</code>, <code>"take" | "release"</code>, <code>boolean</code></td><td><code>onsessionaction(session, {"{ id, action }"})</code>. The host flips the kind after its reply.</td></tr>
        <tr><td><code>terminal</code>, <code>terminalOpen</code>, <code>activePane</code></td><td><code>Snippet</code>, <code>boolean</code>, <code>"conversation" | "terminal"</code> (bindable)</td><td>Terminal mounted once in the context panel; hidden, never re-created. <code>onpanechange({"{ pane, open }"})</code> is layout-only.</td></tr>
        <tr><td><code>wideBreakpoint</code>, <code>pendingCount</code>, <code>labels</code></td><td><code>number</code>, <code>number</code>, <code>Record&lt;string, string&gt;</code></td><td>Terminal folds under 1200 px; pending count beside the title.</td></tr>
        <tr><td><code>compact</code>, <code>compactBreakpoint</code>, <code>sidePaneOpen</code></td><td><code>boolean</code>, <code>number</code>, <code>boolean</code> (bindable)</td><td>Side pane behind a toggle at or under the breakpoint (768 px, the AppShell 48rem edge).</td></tr>
        <tr><td><code>appHeader</code>, <code>children</code>, <code>composer</code>, <code>empty</code>, <code>headerActions</code>, <code>sidePane</code></td><td><code>Snippet</code></td><td>App header (standalone), conversation, composer override, empty state, extra actions, pane override.</td></tr>
        <tr><td><code>composerValue</code>, <code>onsubmit</code>, <code>onstop</code>…</td><td>—</td><td>Set <code>composerPreserveWhitespace</code> and disable <code>composerClearOnSubmit</code> to retain literal drafts.</td></tr>
      </tbody>
    </table>

    <h3>ChatMessage (code mode)</h3>
    <table class="docs-table">
      <thead><tr><th>{text().prop}</th><th>{text().type}</th><th>{text().desc}</th></tr></thead>
      <tbody>
        <tr><td><code>variant</code></td><td><code>"bubble" | "code"</code></td><td>Code drops the assistant bubble and goes full width.</td></tr>
        <tr><td><code>blocks</code></td><td><code>ChatMessageBlock[]</code></td><td>text / code / tool-call / permission / terminal (contract shape).</td></tr>
        <tr><td><code>onpermission</code></td><td><code>(toolCallId, value, choice, intent) =&gt; void</code></td><td>Permission block decisions.</td></tr>
      </tbody>
    </table>
  </section>

  <section class="docs-section" id="a11y">
    <h2>{text().a11yTitle}</h2>
    <ul class="docs-token-list">
      <li>Tool calls are native disclosure buttons (<code>aria-expanded</code>, <code>aria-controls</code>); a running call sets <code>aria-busy</code>.</li>
      <li>Permission choices are labelled by action and tool, and support arrow keys. Escape never decides. The card never takes focus automatically.</li>
      <li>Opening a terms review moves focus to its heading; Back or Escape closes it without answering and returns focus to the choice. Expiry or loss of control closes it the same way.</li>
      <li>The session list is a labelled navigation with one tab stop; arrows, Home and End move across machine groups.</li>
      <li>In compact layout, the pane toggle carries <code>aria-expanded</code> / <code>aria-controls</code>; Escape closes the pane and returns focus. Escape never approves or denies.</li>
      <li>Below the compact breakpoint, Conversation / Terminal are tabs (arrows, Home, End). The hidden pane keeps its scroll and draft but leaves focus.</li>
      <li>Question choices are native radios and checkboxes inside a <code>fieldset</code> and <code>legend</code>; free text has a visible label. Nothing is focused automatically; a failed submit focuses the first invalid field and links its message through <code>aria-describedby</code>.</li>
      <li>Spinners and pulses stop under <code>prefers-reduced-motion</code>.</li>
    </ul>
  </section>
</div>

<style>
  .chat-code-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .chat-code-desc {
    color: var(--st-semantic-text-secondary);
    line-height: 1.5;
    margin: 0 0 1rem;
    max-width: 60rem;
  }

  .docs-page,
  .docs-section,
  .chat-code-stack {
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }

  .chat-code-frame.docs-example {
    container-type: inline-size;
    width: 100%;
    display: block;
    min-width: 0;
    padding: 0;
    border: 0;
  }

  .remote-stop {
    display: flex;
    justify-content: end;
  }

  @container (max-width: 38rem) {
    .chat-code-frame :global(.st-appHeader__bar) {
      grid-template-columns: 1fr auto;
      height: auto;
      gap: 0.5rem;
      padding: 0.5rem;
    }

    .chat-code-frame :global(.st-appHeader__bar .st-appHeader__actions) {
      grid-column: 2;
      grid-row: 1;
    }

    .chat-code-frame :global(.st-appHeader__readerContent) {
      grid-column: 1 / -1;
      grid-row: 2;
    }

    .remote-stop :global(button) {
      width: 100%;
      white-space: normal;
    }

    .chat-code-frame :global(.st-chatCodeWorkspace__empty) {
      padding: 0.5rem;
    }
  }

  .chat-code-frame--desktop {
    --st-component-chatCodeWorkspace-height: 68rem;
  }

  .chat-code-app {
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-md, 0.5rem);
    display: flex;
    flex-direction: column;
    height: 60rem;
    overflow: hidden;
  }

  .chat-code-app :global(.chat-code-app__workspace) {
    --st-component-chatCodeWorkspace-height: auto;
    flex: 1 1 auto;
    min-height: 0;
  }

  .chat-code-xterm {
    background: var(--st-semantic-surface-inverse);
    color: var(--st-semantic-text-inverse);
    flex: 1 1 auto;
    font-family: var(--st-font-mono, monospace);
    font-size: 0.8125rem;
    margin: 0;
    overflow: auto;
    padding: var(--st-spacing-3, 0.75rem);
  }

  .chat-code-frame--phone {
    --st-component-chatCodeWorkspace-height: 50rem;
    margin-inline: auto;
    max-width: 390px;
  }

  .chat-code-frame--empty {
    --st-component-chatCodeWorkspace-height: 45rem;
  }

  .chat-code-meta {
    align-items: center;
    color: var(--st-semantic-text-secondary);
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }

  .chat-code-stack {
    display: grid;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    max-width: 48rem;
  }

  .chat-code-list {
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-md, 0.5rem);
    max-width: 22rem;
  }
</style>
