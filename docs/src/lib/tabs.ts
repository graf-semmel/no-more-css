/**
 * Docs-only ARIA tablist interaction helper (never imported into `src/` or `dist/`).
 */

function selectTab(tabs: HTMLButtonElement[], active: HTMLButtonElement): void {
  for (const tab of tabs) {
    const isSelected = tab === active;
    tab.setAttribute("aria-selected", String(isSelected));
    tab.setAttribute("tabindex", isSelected ? "0" : "-1");
    const panelId = tab.getAttribute("aria-controls");
    if (panelId) {
      const panel = document.getElementById(panelId);
      if (panel) panel.hidden = !isSelected;
    }
  }
}

export function initTablist(tablist: HTMLElement | null): void {
  if (!tablist) return;

  const tabs = Array.from(
    tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  );

  tablist.addEventListener("click", (event) => {
    const target = (event.target as Element | null)?.closest<HTMLButtonElement>(
      '[role="tab"]'
    );
    if (target) selectTab(tabs, target);
  });

  tablist.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target as HTMLButtonElement);
    if (index === -1) return;
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex !== -1) {
      event.preventDefault();
      tabs[nextIndex].focus();
      selectTab(tabs, tabs[nextIndex]);
    }
  });
}

export function initAllTabs(selector = "[data-tabs]"): void {
  document.querySelectorAll<HTMLElement>(selector).forEach((container) => {
    initTablist(container.querySelector<HTMLElement>('[role="tablist"]'));
  });
}
