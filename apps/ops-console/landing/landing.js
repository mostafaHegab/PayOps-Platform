// The landing page's only script. The page works without it: the year is also in the HTML.
document.getElementById('copyright-year').textContent = String(new Date().getFullYear());
