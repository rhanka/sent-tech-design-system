import type { NodeSpec } from "../../examples";

interface ModalState {
  confirmOpen: boolean;
  footerOpen: boolean;
}

export function createModalDemoNodes(
  fr: boolean,
  state: ModalState,
  setState: (next: Partial<ModalState>) => void
): NodeSpec[] {
  const tr = (frText: string, enText: string) => (fr ? frText : enText);

  return [
    {
      el: "div",
      props: { class: "ld-row" },
      children: [
        {
          comp: "Button",
          props: { "aria-label": tr("Ouvrir le dialogue", "Open dialog"), onClick: () => setState({ confirmOpen: true }) },
          children: [tr("Ouvrir", "Open dialog")]
        },
        {
          comp: "Button",
          props: { variant: "secondary", onClick: () => setState({ footerOpen: true }) },
          children: [tr("Voir le statut", "Show status")]
        },
        {
          comp: "Modal",
          props: {
            open: state.confirmOpen,
            alignment: "center",
            title: tr("Aperçu du thème", "Theme preview"),
            description: tr(
              "Le thème est disponible en aperçu.",
              "The theme is available to preview."
            ),
            onClose: () => setState({ confirmOpen: false })
          },
          children: [
            {
              el: "p",
              children: [
                tr(
                  "Le contenu du modal reste neutre et fourni par l'application hôte.",
                  "Modal content stays product-neutral and is supplied by the host application."
                )
              ]
            }
          ]
        },
        {
          comp: "Modal",
          props: {
            open: state.footerOpen,
            alignment: "center",
            title: tr("Statut du thème", "Theme status"),
            description: tr(
              "Le thème est à jour.",
              "The theme is up to date."
            ),
            onClose: () => setState({ footerOpen: false })
          },
          children: [
            {
              el: "p",
              children: [
                tr(
                  "La configuration actuelle est active.",
                  "The current configuration is active."
                )
              ]
            }
          ]
        }
      ]
    }
  ];
}
