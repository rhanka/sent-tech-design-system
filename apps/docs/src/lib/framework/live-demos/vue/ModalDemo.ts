// Démo Vue interactive du Modal : composant à fonction de rendu (defineComponent
// + h), état local via ref, déclenché par un bouton. Aucun SFC : cohérent avec
// vue-island. Le Modal Vue émet `close`, expose un slot `default` (corps) et un
// slot `footer`.
//
// 100 % client : importée dynamiquement par live-island.ts ; jamais au prerender.

type VueModule = typeof import("vue");

type DsVue = {
  Button: unknown;
  Modal: unknown;
};

export function createModalDemo(Vue: VueModule, ds: DsVue, fr: boolean): unknown {
  const { defineComponent, h, ref } = Vue;
  const { Button, Modal } = ds;

  const tr = (frText: string, enText: string) => (fr ? frText : enText);

  return defineComponent({
    name: "ModalDemoVue",
    setup() {
      const confirmOpen = ref(false);
      const footerOpen = ref(false);

      return () =>
        h("div", { class: "ld-row" }, [
          h(
            Button as never,
            { "aria-label": tr("Ouvrir le dialogue", "Open dialog"), onClick: () => (confirmOpen.value = true) },
            { default: () => tr("Ouvrir", "Open dialog") }
          ),
          h(
            Button as never,
            { variant: "secondary", onClick: () => (footerOpen.value = true) },
            { default: () => tr("Voir le statut", "Show status") }
          ),
          h(
            Modal as never,
            {
              open: confirmOpen.value,
              alignment: "center",
              title: tr("Aperçu du thème", "Theme preview"),
              description: tr(
                "Le thème est disponible en aperçu.",
                "The theme is available to preview."
              ),
              onClose: () => (confirmOpen.value = false)
            },
            {
              default: () =>
                h(
                  "p",
                  tr(
                    "Le contenu du modal reste neutre et fourni par l'application hôte.",
                    "Modal content stays product-neutral and is supplied by the host application."
                  )
                )
            }
          ),
          h(
            Modal as never,
            {
              open: footerOpen.value,
              alignment: "center",
              title: tr("Statut du thème", "Theme status"),
              description: tr(
                "Le thème est à jour.",
                "The theme is up to date."
              ),
              onClose: () => (footerOpen.value = false)
            },
            {
              default: () =>
                h(
                  "p",
                  tr(
                    "La configuration actuelle est active.",
                    "The current configuration is active."
                  )
                ),
              footer: () => h(
                Button as never,
                { onClick: () => (footerOpen.value = false) },
                { default: () => tr("Fermer", "Close") }
              )
            }
          )
        ]);
    }
  });
}
