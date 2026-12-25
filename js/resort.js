(() => {
  const header=document.querySelector('header');
  const menu=header.querySelector('.menu');
  function setMenu(open){
    header.classList.toggle('open',open);
    menu.setAttribute('aria-expanded',open);
  }
  menu.onclick=()=>setMenu(!header.classList.contains('open'));
  document.addEventListener('click',event=>{
    if(!header.contains(event.target)||event.target.closest('a'))setMenu(false);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && header.classList.contains('open')){
      setMenu(false);
      menu.focus();
    }
  });
  const bar=()=>header.classList.toggle('solid',scrollY>100);
  addEventListener('scroll',bar,{passive:true});
  bar();
  const rooms=[...document.querySelectorAll('.rooms input')];
  const select=document.querySelector('#suite-choice');
  const choose=document.querySelector('#choose');
  function showRoom(index){
    document.querySelector('.room-photo').classList.toggle('terrace',index===1);
    document.querySelectorAll('.room-note p').forEach((el,i)=>el.hidden=i!==index);
    rooms[index].checked=true;
    choose.setAttribute('aria-label',rooms[index].value+' を選んでプランへ');
  }
  rooms.forEach((room,i)=>room.onchange=()=>{
    showRoom(i);
    select.selectedIndex=i;
  });
  select.onchange=()=>{
    if(select.selectedIndex<2)showRoom(select.selectedIndex);
  };
  choose.onclick=()=>{
    select.value=rooms.find(room=>room.checked).value;
    document.querySelector('#request').dispatchEvent(new Event('stay'));
  };
  const extras=[...document.querySelectorAll('input[type=checkbox]')];
  for(const option of extras)option.onchange=()=>{
    for(const other of extras)if(other.value===option.value)other.checked=option.checked;
  };
  document.querySelector('#request').addEventListener('reset',()=>{
    showRoom(0);
    extras.forEach(el=>el.checked=false);
  });
})();
