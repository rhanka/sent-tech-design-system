const target = document.querySelector("#example")!;
const framework = new URLSearchParams(location.search).get("framework");
switch (framework) {
  case "angular": {
    await import("@angular/compiler");
    const { mountAngularAlignment } = await import("./alignment-angular.js");
    await mountAngularAlignment(target);
    break;
  }
  case "vue": {
    const { mountVueAlignment } = await import("./alignment-vue.mjs");
    mountVueAlignment(target);
    break;
  }
  case "react": {
    const { createElement, useState } = await import("react");
    const { flushSync } = await import("react-dom");
    const { createRoot } = await import("react-dom/client");
    const ds = await import("@sentropic/design-system-react");
    const { mountJsxAlignment } = await import("./alignment-vdom.mjs");
    await import("@sentropic/design-system-react/styles.css");
    const root = createRoot(target);
    mountJsxAlignment(target, { h: createElement, useState, flush: flushSync, render: root.render.bind(root), ds });
    break;
  }
  case "preact": {
    const { h, render } = await import("preact");
    const { useState } = await import("preact/hooks");
    const { flushSync } = await import("preact/compat");
    const ds = await import("@sentropic/design-system-preact");
    const { mountJsxAlignment } = await import("./alignment-vdom.mjs");
    await import("@sentropic/design-system-preact/styles.css");
    mountJsxAlignment(target, { h, useState, flush: flushSync, render: vnode => render(vnode, target), ds });
    break;
  }
  default: {
    const { mount } = await import("svelte");
    const { default: Alignment } = await import("./Alignment.svelte");
    mount(Alignment, { target });
  }
}
