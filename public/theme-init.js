(function () {
  var root = document.documentElement;
  var theme = "dark";
  try {
    var saved = window.localStorage.getItem("sahra-theme");
    if (saved === "light" || saved === "dark") theme = saved;
    else if (window.matchMedia)
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  } catch (e) {
    try {
      if (window.matchMedia)
        theme = window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    } catch (_) {}
  }
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "light" ? "#F5F0E6" : "#201D20");
})();
