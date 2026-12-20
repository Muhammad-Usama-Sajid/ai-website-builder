// Runs before the page draws, so it never flashes the wrong theme.
// The choice ('system', 'light' or 'dark') is kept in this browser only.
(function () {
  var choice = 'system';
  try { choice = JSON.parse(localStorage.getItem('board.theme')) || 'system'; } catch (e) { /* storage blocked */ }
  var media = window.matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    var dark = choice === 'dark' || (choice === 'system' && media.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  window.setTheme = function (next) {
    choice = next;
    try { localStorage.setItem('board.theme', JSON.stringify(next)); } catch (e) { /* storage blocked */ }
    apply();
  };
  window.getTheme = function () { return choice; };
  media.addEventListener('change', apply);
  apply();
})();
