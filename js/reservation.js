(() => {
  const byId=id=>document.getElementById(id);
  const form=byId('request');
  const arrival=byId('arrival-date'), departure=byId('departure-date');
  const title=byId('step-title'), summary=byId('summary'), error=byId('error');
  const mode=byId('mode'), message=byId('message');
  let question=false, step=1;
  const dubai=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'});
  function updateDates(){
    arrival.min=dubai.format(new Date());
    const start=arrival.value>arrival.min ? arrival.value : arrival.min;
    const date=new Date(start+'T00:00:00Z');
    if(!Number.isFinite(date.getTime()))return;
    date.setUTCDate(date.getUTCDate()+1);
    departure.min=date.toISOString().split('T')[0];
  }
  arrival.addEventListener('change',updateDates);
  function add(label,value){
    const key=document.createElement('dt'), detail=document.createElement('dd');
    key.textContent=label;
    detail.textContent=value;
    summary.append(key,detail);
  }
  function review(){
    if(!question){
      const nights=(departure.valueAsNumber-arrival.valueAsNumber)/86400000;
      add('日程',arrival.value+' — '+departure.value+' · '+nights+'泊');
      add('客室・人数',byId('suite-choice').value+' · '+byId('guests').value);
      const extras=[...form.querySelectorAll('#extras input:checked')].map(el=>el.value);
      if(extras.length)add('オプション',extras.join(', '));
    }
    add('連絡先',byId('guest-name').value.trim()+' · '+byId('email').value);
    add('関心のある内容',byId('interest').value);
    if(message.value.trim())add(question?'質問':'ご希望',message.value);
  }
  function clearError(){
    for(const el of form.querySelectorAll('[aria-invalid]')){
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    }
    error.textContent='';
  }
  function show(next,focus=true){
    step=next;
    clearError();
    summary.replaceChildren();
    byId('dates').hidden=byId('extras').hidden=step!==1;
    byId('guest').hidden=step!==2;
    summary.hidden=step!==3;
    byId('prev').hidden=step===(question?2:1);
    byId('done').hidden=step!==4;
    form.querySelector('.steps').hidden=step===4;
    mode.textContent=question?'宿泊プランに戻る':'お問い合わせ';
    byId('message-title').textContent=question?'ご質問':'ご希望（任意）';
    message.required=question;
    byId('progress').textContent=question?'お問い合わせ · '+(step-1)+' / 2':'宿泊プラン · '+step+' / 3';
    title.textContent=['','ご希望の日程','お客様情報','内容のご確認'][step]||'';
    byId('next').textContent=step===3?'デモを完了する':'次へ';
    if(step===3)review();
    if(focus){
      const target=step===4?byId('clear-request'):title;
      target.focus({preventScroll:true});
      form.scrollIntoView({block:'start'});
    }
  }
  function validate(group){
    for(const el of group.querySelectorAll('input,textarea,select')){
      const empty=el.required&&!el.value.trim();
      if(!empty&&el.validity.valid)continue;
      el.setAttribute('aria-invalid','true');
      el.setAttribute('aria-describedby','error');
      error.textContent=el===arrival?'ドバイの本日以降の日付を選択してください。':
        el===departure?'チェックインより後の日付を選択してください。':el===message?'ご質問をご記入ください。':
        el===byId('guests')?'人数を1以上の整数で入力してください。':
        el===byId('email')?'メールアドレスの形式をご確認ください。':'サンプルのお名前を入力してください。';
      el.focus();
      return false;
    }
    return true;
  }
  form.noValidate=true;
  form.onsubmit=event=>{
    event.preventDefault();
    if(step===4)return;
    clearError();
    updateDates();
    if(!question && step===3 && ![arrival,departure].every(el=>el.validity.valid))show(1);
    if(step<3&&!validate(byId(step===1?'dates':'guest')))return;
    show(step+1);
  };
  byId('prev').onclick=()=>show(step-1);
  byId('sample').onclick=()=>{
    byId('guest-name').value='Alex Example';
    byId('email').value='alex@example.com';
    clearError();
  };
  byId('clear-request').onclick=()=>{
    form.reset();
    question=false;
    updateDates();
    show(1);
  };
  mode.onclick=()=>{
    question=!question;
    show(question?2:1);
  };
  document.querySelectorAll('header .plan,#experiences a[href="#reservation"]').forEach(link=>{
    link.addEventListener('click',()=>{
      if(question||step===4)form.dispatchEvent(new Event('stay'));
    });
  });
  form.addEventListener('stay',()=>{
    question=false;
    show(1,false);
  });
  updateDates();
  show(1,false);
})();
