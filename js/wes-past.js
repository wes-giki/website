// Events: rest the mouse on a ticket's photo (or tap it) to open that event's photos large in the middle of the screen.
// The page stays visible behind, faded. Arrows / swipe move between photos.
// Click anywhere outside the photo, scroll, or press Esc to close.
// Photos come from each ticket's hidden list: <ul class="wes-ticket__photos"><li data-src="..." data-alt="..."></li></ul>
(function(){
  var lb=document.createElement('div');
  lb.className='wes-lb'; lb.hidden=true;
  lb.setAttribute('role','dialog'); lb.setAttribute('aria-modal','true'); lb.setAttribute('aria-label','Event photos');
  lb.innerHTML='<figure class="wes-lb__fig"><img class="wes-lb__img" alt=""><figcaption class="wes-lb__cap"></figcaption><div class="wes-lb__count" aria-live="polite"></div></figure>'+
    '<button class="wes-lb__btn wes-lb__btn--prev" type="button" aria-label="Previous photo">&#8249;</button>'+
    '<button class="wes-lb__btn wes-lb__btn--next" type="button" aria-label="Next photo">&#8250;</button>'+
    '<button class="wes-lb__close" type="button" aria-label="Close">&times;</button>';
  document.body.appendChild(lb);
  var img=lb.querySelector('.wes-lb__img'), cap=lb.querySelector('.wes-lb__cap'), count=lb.querySelector('.wes-lb__count'),
      photos=[], i=0, lastFace=null, openCard=null, ignoreCard=null;

  function show(){
    var p=photos[i]; img.src=p.src; img.alt=p.alt;
    count.textContent=photos.length>1?(i+1)+' / '+photos.length:'';
    lb.classList.toggle('is-single',photos.length<2);
  }
  function go(k){ if(photos.length<2)return; i=(k+photos.length)%photos.length; show(); }
  function open(card){
    if(openCard===card)return;
    photos=[].map.call(card.querySelectorAll('.wes-ticket__photos li'),function(li){
      return {src:li.getAttribute('data-src'),alt:li.getAttribute('data-alt')||''};
    });
    if(!photos.length)return;
    i=0; openCard=card; lastFace=card.querySelector('.wes-ticket__photo');
    var n=card.querySelector('.wes-ticket__name'); cap.textContent=n?n.textContent:'';
    show(); lb.hidden=false;
    requestAnimationFrame(function(){lb.classList.add('is-on');});
  }
  function close(e){
    if(lb.hidden)return;
    lb.classList.remove('is-on'); lb.hidden=true; openCard=null;
    // don't instantly reopen the ticket the pointer is resting on
    if(e&&e.clientX!=null){
      var under=document.elementFromPoint(e.clientX,e.clientY);
      ignoreCard=under&&under.closest?under.closest('.wes-ticket'):null;
    }
    if(e&&e.type==='keydown'&&lastFace)lastFace.focus({preventScroll:true});
  }

  // close on any click that isn't on the photo or the arrows
  lb.addEventListener('click',function(e){
    if(e.target.closest('.wes-lb__btn--prev')){go(i-1);return;}
    if(e.target.closest('.wes-lb__btn--next')){go(i+1);return;}
    if(e.target===img)return;
    close(e);
  });
  // scrolling closes it so the page scrolls freely
  lb.addEventListener('wheel',function(e){close(e);},{passive:true});
  document.addEventListener('keydown',function(e){
    if(lb.hidden)return;
    if(e.key==='Escape')close(e);
    else if(e.key==='ArrowLeft')go(i-1);
    else if(e.key==='ArrowRight')go(i+1);
  });
  // phones: swipe left/right for next photo, swipe up/down to close
  var x0=null,y0=null;
  lb.addEventListener('touchstart',function(e){x0=e.touches[0].clientX;y0=e.touches[0].clientY;},{passive:true});
  lb.addEventListener('touchend',function(e){
    if(x0===null)return;
    var dx=e.changedTouches[0].clientX-x0, dy=e.changedTouches[0].clientY-y0;
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))go(dx<0?i+1:i-1);
    else if(Math.abs(dy)>60)close();
    x0=y0=null;
  });

  document.querySelectorAll('.wes-ticket').forEach(function(card){
    var face=card.querySelector('.wes-ticket__photo'), t=null;
    if(!face)return;
    // mouse: open after a short pause over the photo (so passing over while scrolling doesn't trigger it)
    face.addEventListener('mousemove',function(){
      if(ignoreCard===card||t||!lb.hidden)return;
      t=setTimeout(function(){t=null;open(card);},250);
    });
    face.addEventListener('mouseleave',function(){clearTimeout(t);t=null;if(ignoreCard===card)ignoreCard=null;});
    // tap / click / Enter opens straight away (it's a <button>)
    face.addEventListener('click',function(){clearTimeout(t);t=null;ignoreCard=null;open(card);});
  });
})();
