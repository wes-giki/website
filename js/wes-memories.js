// Home "Our Memories": once the section scrolls into view, one photo bubble at a time pops out
// (grows past its circle with a pink glow), holds, shrinks back, then another bubble elsewhere pops.
// Pauses while the mouse is over the bubbles or the section is off screen. Still with "reduce motion" on.
// Clicking a bubble opens the full photo in the viewer (js/wes-gallery.js).
(function(){
  var sec=document.querySelector('.wes-memories');
  if(!sec)return;
  var btns=[].slice.call(sec.querySelectorAll('.wes-mem__btn'));
  if(!btns.length)return;
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;

  // a scattered order, so the next pop is somewhere else on the page
  var order=btns.map(function(_,i){return i;});
  for(var k=order.length-1;k>0;k--){var j=Math.floor(Math.random()*(k+1));var t=order[k];order[k]=order[j];order[j]=t;}

  var HOLD=1800, GAP=600, step=0, timer=null, visible=false, hovering=false, cur=null;
  function pop(){
    if(!visible||hovering)return;
    // skip bubbles hidden on small screens
    for(var n=0;n<order.length;n++){cur=btns[order[step%order.length]];step++;if(cur.offsetParent)break;}
    cur.classList.add('is-on'); sec.classList.add('is-popping');
    timer=setTimeout(unpop,HOLD);
  }
  function unpop(){
    if(cur)cur.classList.remove('is-on'); cur=null; sec.classList.remove('is-popping');
    timer=setTimeout(pop,GAP);
  }
  function stop(){clearTimeout(timer);timer=null;if(cur)cur.classList.remove('is-on');cur=null;sec.classList.remove('is-popping');}
  function start(){if(!timer&&visible&&!hovering)timer=setTimeout(pop,400);}

  var list=sec.querySelector('.wes-memories__list');
  list.addEventListener('mouseenter',function(){hovering=true;stop();});
  list.addEventListener('mouseleave',function(){hovering=false;start();});

  if('IntersectionObserver' in window){
    new IntersectionObserver(function(entries){
      visible=entries[0].isIntersecting;
      if(visible)start();else stop();
    },{threshold:.35}).observe(sec);
  }else{visible=true;start();}
})();
