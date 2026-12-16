/* Mobile nav toggle. Needs .wes-nav-toggle and #wes-nav */
(function(){
  var b=document.querySelector('.wes-nav-toggle'),n=document.getElementById('wes-nav');
  if(!b||!n)return;
  b.addEventListener('click',function(){var o=n.classList.toggle('is-open');b.setAttribute('aria-expanded',o);});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&n.classList.contains('is-open')){n.classList.remove('is-open');b.setAttribute('aria-expanded','false');b.focus();}});
})();
