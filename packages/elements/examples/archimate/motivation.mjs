export function motivationViews(define, view) {
  define("stakeholder", "Partie prenante", {
    treasurer: "Trésorière", director: "Direction", digital: "Équipe numérique", outreach: "Médiation",
  });
  define("driver", "Moteur", {
    costs: "Coût du prêt", balance: "Équilibre financier", trust: "Confiance des élus", satisfaction: "Avis des membres",
    range: "Outils proposés", reach: "Accès au quartier", income: "Cotisations", impact: "Utilité des prêts",
    leadTime: "Délai de mise en rayon", reliability: "Fiabilité du service", demandGrowth: "Nouveaux besoins", exposure: "Vol de comptes",
  });
  define("assessment", "Évaluation", {
    costly: "Réparations en hausse", fewer: "Moins de réadhésions", impatient: "Retraits trop lents", missing: "Kits incomplets",
    requests: "Forte demande de scies", distant: "Quartiers mal desservis", breach: "Prêt sous un faux nom",
    audit: "Bilan du prêt", swot: "Diagnostic stratégique", context: "Analyse du réseau", strengths: "Forces", weaknesses: "Faiblesses",
    chances: "Occasions", threats: "Menaces", donors: "Dons réguliers", expertise: "Bénévoles qualifiés", aging: "Parc vieillissant",
    hours: "Horaires réduits", partnership: "Atelier partenaire", grant: "Aide municipale", theft: "Vols en hausse", inflation: "Pièces plus chères",
  });
  define("goal", "Objectif", {
    mission: "Partager les outils", vision: "Équiper chaque foyer", affordable: "Réduire les frais", nearby: "Prêter à proximité",
    durable: "Prolonger les usages", viable: "Financer le parc", simple: "Éviter les ressaisies", choice: "Diversifier le parc",
    quality: "Livrer sans défaut", agile: "Adapter les horaires", loyal: "Fidéliser les membres", consistent: "Fiabiliser les fiches",
    secure: "Écarter la fraude", protect: "Protéger les comptes", renew: "Accroître les adhésions",
  });
  define("principle", "Principe", {
    once: "Saisir une seule fois", share: "Mutualiser les achats", flexible: "Réserver par créneau", test: "Tester avant le prêt",
    unique: "Une fiche par outil", strong: "Deux preuves d’identité", reuse: "Réparer avant achat",
  });
  define("constraint", "Contrainte", { limit: "Budget annuel fixe", local: "Un seul dépôt par site" });
  define("requirement", "Exigence", {
    parts: "Suivre les pièces", auth: "Vérifier le membre", otp: "Exiger un code unique", reminder: "Relancer avant échéance", kitList: "Lister les accessoires",
  });
  define("outcome", "Résultat", {
    saved: "Coût : −10 %", returned: "90 % de réadhésions", complete: "99 % de kits complets", reused: "60 outils réparés",
    pooled: "30 achats en commun", active: "500 membres actifs", tested: "100 % de kits testés",
  });
  define("value", "Valeur", {
    solidarity: "Entraide", sobriety: "Sobriété", equity: "Équité", lasting: "Accès durable aux outils", efficiency: "Rendement du parc",
    growth: "Réseau élargi", lower: "Charges réduites", rotation: "Outils plus utilisés", revenue: "Recettes diversifiées",
    useful: "Prêts plus utiles", price: "Tarif abordable", working: "Outils fiables", available: "Disponibilité", quick: "Retrait express",
    variety: "Choix de kits", guidance: "Aide au choix", reputation: "Confiance", turnaround: "Retour simplifié", bookingEase: "Réservation facile",
    waste: "Moins de déchets", responsive: "Souplesse", knowHow: "Savoir-faire", data: "Stock documenté", network: "Réseau solidaire",
  });
  define("course-of-action", "Plan d’action", {
    pool: "Grouper les achats", fix: "Tenir un atelier", monitor: "Comparer les devis", contact: "Appeler les adhérents",
    recruit: "Ouvrir des permanences", checklist: "Pointer les pièces", trial: "Faire un essai à vide",
    preserve: "Pérenniser le prêt", online: "Ouvrir en ligne", consolidate: "Unifier les stocks",
  });
  define("resource", "Ressource", { website: "Site des prêts", volunteers: "Équipe d’accueil", depot: "Entrepôt", scanners: "Lecteurs de codes" });
  define("grouping", "Groupement", {
    values: "Valeurs du réseau", finances: "Finances", promise: "Promesse aux membres", internal: "Exploitation", learning: "Apprentissage",
    parties: "Parties prenantes", drivers: "Moteurs", findings: "Constats", security: "Sécurité des accès", results: "Résultats",
    principles: "Principes", limits: "Contraintes", requirements: "Exigences", core: "Moyens", targets: "Objectifs stratégiques",
    approach: "Stratégie", abilities: "Capacités", measures: "Résultats clés", plans: "Actions",
  });

  function connect(link, type, pairs, label) {
    for (const [source, ...targets] of pairs) for (const target of targets) link(type, source, target, undefined, label);
  }
  const span = (key, count) => [[key, 0, count - 1]];
  const grouped = (number, title, alt, count, bands, author) => view(number, title, alt, count, (grid, link, decorate) => {
    grid(null, ...Object.keys(bands).map(key => span(key, count)));
    for (const [key, rows] of Object.entries(bands)) grid(key, ...rows);
    author(link, decorate);
  });
  const objectives = ["affordable", "loyal", "quality"];
  const outcomes = ["saved", "returned", "complete"];
  function okr(actions) {
    const results = ["saved", "reused", "pooled", "returned", "active", "complete", "tested"];
    const plans = ["monitor", "fix", "pool", "contact", "recruit", "checklist", "trial"];
    return grouped(actions ? 12 : 11, actions ? "Des actions aux résultats" : "Objectifs et résultats clés",
      "Trois objectifs se mesurent par trois, deux et deux résultats." + (actions ? " Une action contribue à chaque résultat." : ""), 7, {
        goals: [[["affordable", 0, 2], ["loyal", 3, 4], ["quality", 5, 6]]], measures: [results], ...(actions ? { plans: [plans] } : {}),
      }, link => {
        results.forEach((result, index) => {
          link("realization", result, objectives[index < 3 ? 0 : index < 5 ? 1 : 2], undefined, "realization");
          if (actions) link("realization", plans[index], result, undefined, "realization");
        });
      });
  }
  return [
    view(2, "Motivation du prêt", "Le coût des réparations menace le financement du parc. Le suivi des pièces aide à respecter le budget.", 4, (grid, link) => {
      grid(null, ["treasurer"], ["costs"], ["costly", "viable", "saved", "lower"], ["limit", "parts", "reuse"], [null, "stock"]);
      connect(link, "association", [["treasurer", "costs", "viable"], ["costs", "costly", "viable"], ["costly", "viable"], ["saved", "lower"], ["limit", "parts"]]);
      connect(link, "realization", [["saved", "viable"], ["parts", "viable", "reuse"], ["reuse", "viable", "saved"], ["stock", "parts"]]);
    }),
    view(3, "Mission, valeurs et vision", "Le réseau veut équiper chaque foyer. Trois valeurs guident ses trois objectifs stratégiques.", 4, (grid, link) => {
      grid(null, [null, "mission"], [null, "vision", null, "values"], ["affordable", "nearby", "durable"]);
      grid(["values", 3], ["solidarity", "sobriety", "equity"]);
      connect(link, "association", [["mission", "vision"], ["vision", "affordable", "nearby", "durable"]]);
    }),
    grouped(4, "Carte de valeur stratégique", "Quatre perspectives relient les ressources du réseau à la valeur durable des prêts.", 7, {
      finances: [[null, null, null, "lasting"], [["efficiency", 0, 2], ["growth", 4, 6]], ["lower", null, "rotation", null, "revenue", null, "useful"]],
      promise: [["price", "working", "available", "quick", "variety", "guidance", "reputation"]],
      internal: [["turnaround", "bookingEase", "waste", "responsive"]], learning: [["knowHow", "data", "network"]],
    }, (link, decorate) => {
      for (const key of ["finances", "promise", "internal", "learning"]) decorate(key, { bandLayer: "application" });
      connect(link, "influence", [["lower", "efficiency"], ["rotation", "efficiency"], ["revenue", "growth"], ["useful", "growth"], ["efficiency", "lasting"], ["growth", "lasting"]]);
    }),
    grouped(5, "Analyse des parties prenantes", "Quatre responsables suivent onze moteurs du changement. Six constats éclairent leurs priorités.", 11, {
      parties: [[null, "treasurer", null, "director", null, null, null, "digital", null, "outreach"]],
      drivers: [["costs", null, "balance", null, "trust", null, "satisfaction", null, "range", null, "reach"],
        [null, null, "income", "impact", null, "leadTime", null, "reliability", null, "demandGrowth"]],
      findings: [["costly", null, "fewer", null, null, null, "impatient", null, "missing", "requests", "distant"]],
    }, link => connect(link, "association", [
      ["treasurer", "costs", "balance", "income"], ["director", "balance", "income", "impact", "trust", "leadTime"],
      ["digital", "leadTime", "satisfaction", "reliability", "range"], ["outreach", "range", "demandGrowth", "reach"], ["balance", "income"],
      ["costs", "costly"], ["income", "fewer"], ["satisfaction", "impatient"], ["range", "missing"], ["demandGrowth", "requests"], ["reach", "distant"],
    ])),
    grouped(6, "Parties prenantes", "La direction, la trésorière et l’équipe numérique partagent six priorités pour le prêt.", 7, {
      parties: [[["treasurer", 0, 1], ["director", 2], ["digital", 5]]],
      drivers: [["costs", "balance", null, "satisfaction", "leadTime", "range", "reliability"]],
      goals: [["affordable", "viable", null, "wait", "simple", "choice", "quality"]],
    }, link => connect(link, "association", [
      ["treasurer", "costs", "balance"], ["director", "balance", "satisfaction", "leadTime", "viable"], ["digital", "satisfaction", "leadTime", "range", "reliability"],
      ["costs", "affordable"], ["balance", "viable"], ["satisfaction", "wait"], ["leadTime", "wait", "simple"], ["range", "choice"], ["reliability", "quality"],
    ])),
    view(7, "Principes du réseau", "Cinq principes réalisent sept objectifs. Trois principes contribuent à réduire les frais.", 7, (grid, link) => {
      grid(null, ["wait", "simple", "affordable", "agile", "loyal", "quality", "consistent"], [["once", 0, 1], ["share", 2], ["flexible", 3], ["test", 4], ["unique", 5, 6]]);
      connect(link, "realization", [["once", "wait", "simple", "affordable"], ["share", "affordable"], ["flexible", "affordable", "agile"], ["test", "loyal"], ["unique", "quality", "consistent"]]);
    }),
    view(8, "Risques et sécurité", "Pour empêcher les prêts frauduleux, le portail demande un code à usage unique.", 3, (grid, link) => {
      grid(null, ["exposure"], ["breach"], ["secure", ["security", 1, 2, 3]], ["auth"], ["mail"]);
      grid("security", [null, "protect"], [null, "otp", "strong"]);
      connect(link, "association", [["exposure", "breach"], ["breach", "secure"]]);
      connect(link, "specialization", [["protect", "secure"], ["auth", "otp"]]);
      connect(link, "realization", [["mail", "auth"], ["auth", "secure"], ["otp", "strong"], ["strong", "protect"]]);
    }),
    view(9, "Diagnostic SWOT", "Le réseau met en regard ses forces, ses faiblesses, les occasions et les menaces.", 1, grid => {
      grid(null, ["audit"]);
      grid("audit", ["swot"]);
      grid("swot", ["context"]);
      grid(["context", 2], ["strengths", "weaknesses"], ["chances", "threats"]);
      grid(["strengths", 2], ["donors", "expertise"]);
      grid(["weaknesses", 2], ["aging", "hours"]);
      grid(["chances", 2], ["partnership", "grant"]);
      grid(["threats", 2], ["theft", "inflation"]);
    }),
    view(10, "Des objectifs aux moyens", "Pour qui ? Pourquoi ? Quoi ? Comment ? Avec quoi ? Trois chaînes relient les attentes aux moyens du réseau.", 5, (grid, link, decorate) => {
      const bands = ["parties", "drivers", "findings", "goals", "results"];
      const rows = [["treasurer", "director", "members"], ["costs", "balance", "reliability"], ["costly", "fewer", "missing"], objectives, outcomes];
      grid(null, ...bands.map((key, index) => [...span(key, 4), ...(index === 4 ? [["working", 4]] : [])]),
        [["principles", 0, 1], ["limits", 2, 3]], span("requirements", 4), ["stock", ["core", 1, 3]]);
      bands.forEach((key, index) => grid(key, rows[index]));
      decorate("principles", { joinNext: true });
      grid("principles", ["reuse"]);
      grid("limits", [null, null, "local"]);
      grid("requirements", ["parts", "reminder", "kitList"]);
      grid("core", [null, "loanDesk", "availability", "inventory"]);
      for (let row = 0; row < 3; row++) rows[row].forEach((key, index) => link("association", key, rows[row + 1][index]));
      outcomes.forEach((key, index) => link("realization", key, objectives[index]));
      connect(link, "association", [["members", "working"], ["complete", "working"], ["working", "core"], ["returned", "reminder"], ["local", "kitList"]]);
      connect(link, "realization", [["reuse", "saved"], ["parts", "reuse"], ["local", "complete"], ["stock", "parts"], ["loanDesk", "reminder"], ["availability", "kitList"], ["inventory", "kitList"]]);
    }),
    okr(false), okr(true),
    view(13, "Stratégie du réseau", "Le réseau finance son parc en développant les adhésions et en réduisant ses frais. Quatre ressources soutiennent deux capacités.", 5, (grid, link) => {
      grid(null, [null, null, "director"], ...["targets", "approach", "abilities"].map(key => span(key, 5)));
      grid("targets", [null, null, "viable"], [["renew", 0, 1], ["affordable", 3, 4]]);
      grid("approach", [null, null, "preserve"], [["online", 0, 1], ["consolidate", 3, 4]]);
      grid("abilities", [["intake", 0, 1], ["stock", 3, 4]], ["website", "volunteers", null, "depot", "scanners"]);
      link("association", "director", "viable");
      connect(link, "aggregation", [["viable", "renew", "affordable"], ["preserve", "online", "consolidate"]]);
      connect(link, "realization", [["preserve", "viable"], ["intake", "online"], ["stock", "consolidate"]]);
      connect(link, "assignment", [["website", "intake"], ["volunteers", "intake"], ["depot", "stock"], ["scanners", "stock"]]);
    }),
  ];
}
