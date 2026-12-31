const get = (id) => document.getElementById(id);
function render() {
  const ids = [...document.querySelectorAll("input:checked")].map(
    (input) => input.value,
  );
  const missing = ids.includes("4") && !ids.includes("1");
  const ready = ids.length && !missing;
  get("fork").style.visibility = ready ? "visible" : "hidden";
  get("nodes").replaceChildren();
  if (ready)
    ids.forEach((id, i) => {
      const x = 120 + i * 80;
      for (const tag of ["circle", "text"]) {
        const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
        if (tag === "circle") {
          el.setAttribute("cx", x);
          el.setAttribute("cy", 34);
          el.setAttribute("r", 17);
        } else {
          el.setAttribute("x", x);
          el.setAttribute("y", 39);
          el.textContent = id;
        }
        get("nodes").append(el);
      }
    });
  get("summary").textContent = missing
    ? "Turn 4 edits code added in turn 1. Include turn 1 to replay the fix."
    : !ready
      ? "Select a turn to start a branch."
      : ids.length +
        " commit" +
        (ids.length === 1 ? "" : "s") +
        " · Personal notes excluded";
  get("preview").textContent = ready
    ? "pickit extract " + ids.join(",") + " --branch feature/search"
    : "Waiting for a valid selection";
  document.querySelector('[data-copy="preview"]').disabled = !ready;
}
document.querySelector("form").addEventListener("change", render);
render();
for (const button of document.querySelectorAll("[data-copy]")) {
  const label = button.textContent;
  let timer;
  button.onclick = async () => {
    const source = get(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.textContent);
      button.textContent = "Copied ✓";
    } catch {
      window.getSelection().selectAllChildren(source);
      button.textContent = "Copy manually";
    }
    clearTimeout(timer);
    timer = setTimeout(() => (button.textContent = label), 1800);
  };
}
