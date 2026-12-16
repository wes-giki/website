/* Home gallery: shows the first few photos with a "Show all" button, and opens any photo in a full-size viewer.
   Viewer keys: Left/Right arrows to move, Escape to close. Needs .wes-gallery and #wes-lightbox in index.html. */
(function(){
  var list=document.querySelector('.wes-gallery'),box=document.getElementById('wes-lightbox');
  if(!list||!box)return;
  var thumbs=Array.prototype.slice.call(list.querySelectorAll('.wes-gallery__thumb'));
  var items=Array.prototype.slice.call(list.querySelectorAll('.wes-gallery__item'));
  var more=document.getElementById('wes-gallery-more'),limit=parseInt(list.getAttribute('data-initial'),10)||12;
  if(more&&items.length>limit){
    items.forEach(function(li,i){if(i>=limit)li.hidden=true;});
    more.hidden=false;
    more.addEventListener('click',function(){items.forEach(function(li){li.hidden=false;});more.hidden=true;if(thumbs[limit])thumbs[limit].focus();});
  }
  var img=box.querySelector('.wes-lightbox__img'),cur=0,opener=null;
  function show(i){cur=(i+thumbs.length)%thumbs.length;var t=thumbs[cur],alt=t.querySelector('img').alt;
    img.src=t.getAttribute('data-full');img.alt=alt;img.width=+t.getAttribute('data-w');img.height=+t.getAttribute('data-h');}
  function open(i){opener=thumbs[i];show(i);box.hidden=false;document.body.classList.add('wes-noscroll');box.querySelector('.wes-lightbox__close').focus();}
  function close(){box.hidden=true;document.body.classList.remove('wes-noscroll');img.removeAttribute('src');if(opener){var li=opener.closest('li');if(li)li.hidden=false;thumbs[cur].focus();}}
  thumbs.forEach(function(t,i){t.addEventListener('click',function(){open(i);});});
  box.querySelector('.wes-lightbox__close').addEventListener('click',close);
  box.querySelector('.wes-lightbox__nav--prev').addEventListener('click',function(){show(cur-1);});
  box.querySelector('.wes-lightbox__nav--next').addEventListener('click',function(){show(cur+1);});
  box.addEventListener('click',function(e){if(e.target===box)close();});
  document.addEventListener('keydown',function(e){if(box.hidden)return;
    if(e.key==='Escape'){close();}else if(e.key==='ArrowRight'){show(cur+1);}else if(e.key==='ArrowLeft'){show(cur-1);}
    else if(e.key==='Tab'){var f=Array.prototype.slice.call(box.querySelectorAll('button'));var a=f.indexOf(document.activeElement);
      if(e.shiftKey&&a<=0){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&a===f.length-1){e.preventDefault();f[0].focus();}}});
  /* swipe on phones */
  var x0=null;box.addEventListener('touchstart',function(e){x0=e.touches[0].clientX;},{passive:true});
  box.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;if(Math.abs(dx)>40)show(cur+(dx<0?1:-1));x0=null;});
})();
