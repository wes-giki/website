// Contact form: checks the fields, then opens the visitor's email app (Gmail etc.) with the message
// addressed to WES, like any normal email button (a mailto link).
// The address is read from the form's data-to attribute in contact.html, so it lives in one place.
(function(){
  // "Copy address" buttons
  document.querySelectorAll('.wes-reach__copy').forEach(function(b){
    b.addEventListener('click',function(){
      var text=b.getAttribute('data-copy'), label=b.textContent;
      function done(ok){b.textContent=ok?'Copied!':'Select and copy: '+text;setTimeout(function(){b.textContent=label;},2500);}
      if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(function(){done(true);},function(){done(false);});}
      else done(false);
    });
  });

  var form=document.getElementById('wes-contact-form');
  if(!form)return;
  var to=form.getAttribute('data-to')||'', status=document.getElementById('c-status');
  var rules={
    'c-name':function(v){return v?'':'Please enter your name.';},
    'c-phone':function(v){return !v||/^[+\d][\d\s\-()]{6,19}$/.test(v)?'':'Please enter a valid phone number, or leave it empty.';},
    'c-email':function(v){return !v?'Please enter your email.':(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)?'':'Please enter a valid email address.');},
    'c-msg':function(v){return v?'':'Please write your message.';}
  };
  function check(id){
    var el=document.getElementById(id), msg=rules[id](el.value.trim());
    el.closest('.wes-field').classList.toggle('is-bad',!!msg);
    el.setAttribute('aria-invalid',msg?'true':'false');
    document.getElementById(id+'-err').textContent=msg;
    return !msg;
  }
  Object.keys(rules).forEach(function(id){
    var el=document.getElementById(id);
    el.addEventListener('blur',function(){if(el.value.trim()||el.getAttribute('aria-invalid')==='true')check(id);});
    el.addEventListener('input',function(){if(el.getAttribute('aria-invalid')==='true')check(id);});
  });
  form.addEventListener('submit',function(e){
    e.preventDefault(); status.textContent='';
    var bad=Object.keys(rules).filter(function(id){return !check(id);});
    if(bad.length){document.getElementById(bad[0]).focus();return;}
    var v=function(id){return document.getElementById(id).value.trim();};
    var subject='Message from '+v('c-name')+' (WES website)';
    var body='Name: '+v('c-name')+'\nEmail: '+v('c-email')+(v('c-phone')?'\nPhone: '+v('c-phone'):'')+'\n\n'+v('c-msg');
    // a normal email link: opens the visitor's mail app (Gmail etc.) with the message filled in
    var link=document.createElement('a');
    link.href='mailto:'+to+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
    link.target='_blank'; link.rel='noopener';
    document.body.appendChild(link); link.click(); link.remove();
    status.textContent='Your email app should open with your message to WES. Press Send there.';
  });
})();
