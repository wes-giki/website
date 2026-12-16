/* Home hero montage: slides the photo strip one photo to the left every few seconds and loops forever.
   Needs .wes-montage__grid with .wes-tile children (see index.html and css/wes-home.css).
   Change DELAY to make it faster or slower. The slide speed itself is the transition in wes-home.css. */
(function(){
  var DELAY=3000;
  var track=document.querySelector('.wes-montage__grid');
  if(!track)return;
  var tiles=Array.prototype.slice.call(track.querySelectorAll('.wes-tile'));
  var n=tiles.length;
  var still=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(n<2||still)return;
  /* Copy the first few photos onto the end so the loop has no gap. */
  for(var k=0;k<Math.min(4,n);k++){var c=tiles[k].cloneNode(true);c.setAttribute('data-clone','');track.appendChild(c);}
  var i=0,timer=null;
  function step(){var gap=parseFloat(getComputedStyle(track).columnGap)||0;return tiles[0].getBoundingClientRect().width+gap;}
  function place(animate){track.style.transition=animate?'':'none';track.style.transform='translateX('+(-i*step())+'px)';if(!animate){void track.offsetWidth;track.style.transition='';}}
  function next(){i++;place(true);}
  /* After sliding onto the copies, jump back to the real first photo without animating. */
  track.addEventListener('transitionend',function(e){if(e.propertyName==='transform'&&i>=n){i=0;place(false);}});
  function start(){if(!timer)timer=setInterval(next,DELAY);}
  function stop(){clearInterval(timer);timer=null;}
  document.addEventListener('visibilitychange',function(){if(document.hidden)stop();else{if(i>=n)i=0;place(false);start();}});
  window.addEventListener('resize',function(){place(false);});
  start();
})();
