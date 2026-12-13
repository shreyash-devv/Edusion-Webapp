(()=>{
  const form=document.getElementById('auth-form');
  if(!form) return;
  const err=document.getElementById('auth-err');
  const submit=form.querySelector('button[type="submit"]');
  const mode=form.dataset.mode;
  const next=form.dataset.next||'/app';
  const T=(window.EdusionI18n&&window.EdusionI18n.t)||(k=>k);

  form.addEventListener('submit',async(event)=>{
    event.preventDefault();
    err.textContent='';
    const fields=Array.from(form.querySelectorAll('input'));
    fields.forEach(f=>f.removeAttribute('aria-invalid'));
    const data=Object.fromEntries(new FormData(form).entries());
    submit.disabled=true;
    try{
      const response=await fetch('/api/auth/'+mode,{
        method:'POST',
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify(data)
      });
      const body=await response.json().catch(()=>null);
      if(!response.ok) throw new Error(body?.error?.message||T('err.generic'));
      // A different person may have used this browser before; start them on a fresh note.
      try{localStorage.removeItem('edusion.session');localStorage.removeItem('edusion.pinned');}catch{}
      location.href=next;
    }catch(error){
      // a network failure has no translated message of its own
      err.textContent=error instanceof TypeError?T('err.generic'):error.message;
      submit.disabled=false;
      // mark the fields that fail the browser's own checks and send focus to the first one
      const bad=fields.filter(f=>!f.checkValidity());
      bad.forEach(f=>f.setAttribute('aria-invalid','true'));
      (bad[0]||submit).focus();
    }
  });
})();
