// Démo React interactive du Modal : état local (ouvert/fermé) géré dans le
// composant, déclenchée par un bouton. Écrite en createElement (pas de JSX) pour
// rester cohérente avec react-island et ne demander aucun transform JSX.
//
// 100 % client : importée dynamiquement par live-island.ts ; jamais au prerender.

import type { ComponentType, ReactNode } from "react";

type DsReact = {
  Button: ComponentType<Record<string, unknown>>;
  Modal: ComponentType<Record<string, unknown>>;
};

export function createModalDemo(
  React: typeof import("react"),
  ds: DsReact,
  fr: boolean
): ComponentType {
  const { Button, Modal } = ds;
  const { createElement: h, useState } = React;

  const tr = (frText: string, enText: string) => (fr ? frText : enText);

  return function ModalDemo(): ReactNode {
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [footerOpen, setFooterOpen] = useState(false);

    const footer = h(
      Button,
      { onClick: () => setFooterOpen(false) },
      tr("Fermer", "Close")
    );

    return h(
      "div",
      { className: "ld-row" },
      h(
        Button,
        { "aria-label": tr("Ouvrir le dialogue", "Open dialog"), onClick: () => setConfirmOpen(true), key: "open-confirm" },
        tr("Ouvrir", "Open dialog")
      ),
      h(
        Button,
        { variant: "secondary", onClick: () => setFooterOpen(true), key: "open-footer" },
        tr("Voir le statut", "Show status")
      ),
      h(Modal, {
        key: "confirm",
        open: confirmOpen,
        alignment: "center",
        title: tr("Aperçu du thème", "Theme preview"),
        description: tr(
          "Le thème est disponible en aperçu.",
          "The theme is available to preview."
        ),
        onClose: () => setConfirmOpen(false),
        children: h(
          "p",
          null,
          tr(
            "Le contenu du modal reste neutre et fourni par l'application hôte.",
            "Modal content stays product-neutral and is supplied by the host application."
          )
        )
      }),
      h(Modal, {
        key: "footer",
        open: footerOpen,
        alignment: "center",
        title: tr("Statut du thème", "Theme status"),
        description: tr(
          "Le thème est à jour.",
          "The theme is up to date."
        ),
        onClose: () => setFooterOpen(false),
        footer,
        children: h(
          "p",
          null,
          tr(
            "La configuration actuelle est active.",
            "The current configuration is active."
          )
        )
      })
    );
  };
}
