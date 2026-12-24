'use strict';
const KuchnJAGameUI = (() => {
  const E=KuchnJAGame;
  const ingredientArt=name=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l').replace(/[^a-z0-9]+/g,'-');
  let timer=null, snapshot=null, viewer=null, ad=null, adTimer=null;
  const byId=id=>document.getElementById(id);
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  function button(text,callback,cls='g-btn',disabled=false){
    const b=el('button',cls,text);b.type='button';b.disabled=!!disabled;b.addEventListener('click',callback);return b;
  }
  function cardImage(id,small=false){
    const img=el('img',small?'recipe-thumb':'recipe-img');img.src='./assets/dania/'+E.recipes[id].image;img.alt=E.recipes[id].name;img.draggable=false;return img;
  }
  function ingredient(name,callback,enabled=true,needed=false,count=1){
    const n=el(callback?'button':'div','ingredient-card'+(needed?' needed':''));
    if(callback){n.type='button';n.disabled=!enabled;n.addEventListener('click',callback);}
    const art=el('div','ingredient-art');
    const im=el('img','ingredient-illustration');
    im.alt='';im.draggable=false;im.src='./assets/skladniki/'+ingredientArt(name)+'.webp';
    art.append(im);
    const label=el('span','ingredient-name',name);
    n.append(art,label);
    if(count>1)n.append(el('span','ingredient-count','×'+count));
    n.title=name+(count>1?' ×'+count:'');
    n.setAttribute('aria-label',n.title);
    return n;
  }
  function recipeFace(p){
    const face=el('div','recipe-face');face.append(cardImage(p.active));
    const grid=el('div','recipe-progress-grid');
    E.recipes[p.active].ingredients.forEach(i=>{
      const cell=el('div','recipe-progress-cell'+(p.collected.includes(i)?' checked':''));
      cell.setAttribute('aria-label',i+(p.collected.includes(i)?' — zebrany':' — brak'));
      if(p.collected.includes(i))cell.append(el('span','recipe-tick','✓'));
      grid.append(cell);
    });face.append(grid);return face;
  }
  function titleBlock(title,subtitle){
    const h=el('div','game-section-header');h.append(el('h2','',title));
    if(subtitle!==undefined)h.append(el('span','game-section-sub',subtitle));return h;
  }
  function clearTimer(){if(timer!==null){clearTimeout(timer);timer=null;}}
  function closeModal(){byId('gameModal').hidden=true;byId('modalContent').replaceChildren();}
  function closeReward(){
    if(adTimer!==null){clearTimeout(adTimer);adTimer=null;}
    ad=null;byId('rewardModal').hidden=true;
  }
  function updateReward(){
    if(!ad)return;
    const remaining=ad.remaining;
    byId('rewardProgress').style.width=((5-remaining)*20)+'%';
    byId('rewardStatus').textContent=remaining>0?'Nagroda za '+remaining+' s':'Reklama obejrzana. Możesz odebrać kartę.';
    byId('rewardClaim').disabled=remaining>0;
    if(remaining>0)adTimer=setTimeout(()=>{adTimer=null;if(ad){ad.remaining--;updateReward();}},1000);
  }
  function startReward(key){
    const g=snapshot?.game,p=viewer&&g&&E.player(g,viewer.id);
    if(!g||!E.canReward(g,p,key))return;
    closeModal();closeReward();
    ad={key,remaining:5,code:snapshot.code,startedAt:snapshot.startedAt,id:viewer.id};
    byId('rewardTitle').textContent='Zdobądź kartę: '+E.specials[key].name;
    byId('rewardDescription').textContent='Obejrzyj reklamę testową i odbierz '+E.specials[key].name+'. Odbiór nie zużywa akcji.';
    byId('rewardModal').hidden=false;updateReward();
  }
  function claimReward(){
    if(!ad||ad.remaining>0||!session)return;
    const token=ad;byId('rewardClaim').disabled=true;
    withRoomLock(()=>{
      try{
        const rooms=readRooms(),room=normalizeRoom(rooms[token.code]);
        if(ad!==token||session?.id!==token.id||session?.code!==token.code||!room?.started||room.startedAt!==token.startedAt){
          closeReward();return;
        }
        const error=E.act(room.game,token.id,{type:'adReward',special:token.key});
        closeReward();
        if(error){showRoom(room);say(error,true);return;}
        writeRooms(rooms);showRoom(room);say('Odebrano kartę: '+E.specials[token.key].name+'.');
      }catch(e){closeReward();say('Nie udało się odebrać nagrody.',true);console.warn(e);}
    });
  }
  function stop(){clearTimer();snapshot=null;viewer=null;byId('gameScreen').hidden=true;closeModal();closeReward();}
  function say(message,error=false){feedback('gameFeedback',message,error);}
  function perform(a,seq=snapshot?.game?.seq){
    if(!session)return;
    closeModal();
    withRoomLock(()=>{
      try{
        const rooms=readRooms(),room=normalizeRoom(rooms[session.code]);
        if(!room?.started||!room.game){refreshRoom();return;}
        if(seq!==room.game.seq){showRoom(room);say('Sytuacja na stole zmieniła się. Wybierz akcję jeszcze raz.',true);return;}
        const error=E.act(room.game,session.id,a);
        if(error){showRoom(room);say(error,true);return;}
        writeRooms(rooms);showRoom(room);say('');
      }catch(e){say('Nie udało się wykonać akcji. Spróbuj ponownie.',true);console.warn(e);}
    });
  }
  function botStep(seq,code){
    if(!session||session.code!==code)return;
    withRoomLock(()=>{
      try{
        if(!session||session.code!==code)return;
        const rooms=readRooms(),room=normalizeRoom(rooms[code]);
        if(!room?.started||!room.game||room.game.seq!==seq)return;
        const g=room.game,p=E.current(g),a=E.botAction(g);
        if(!a||!p?.bot)return;
        let err=E.act(g,p.id,a);
        if(err){console.warn('Bot:',err);err=E.act(g,p.id,{type:'end'});}
        if(err)return;
        writeRooms(rooms);showRoom(room);
      }catch(e){console.warn('Błąd ruchu komputera:',e);}
    });
  }
  function schedule(g){
    clearTimer();
    if(g.phase==='play'&&E.current(g)?.bot){
      const seq=g.seq,code=snapshot.code;
      timer=setTimeout(()=>{timer=null;botStep(seq,code);},650);
    }
  }
  function renderRoster(g,id){
    const roster=byId('gameRoster');roster.replaceChildren();roster.style.setProperty('--player-count',g.players.length);roster.style.setProperty('--roster-cols-mobile',Math.min(3,g.players.length));
    roster.style.setProperty('--roster-cols-phone',g.players.length===4?2:Math.min(3,g.players.length));
    roster.dataset.playerCount=String(g.players.length);
    g.players.forEach(p=>{
      const n=el('div','g-player'+(p.id===id?' self':'')+(g.phase==='play'&&E.current(g).id===p.id?' active':''));
      const label=el('div','g-player-line');label.append(el('strong','g-player-name',p.nick),el('span','g-player-score',E.isMaster(g)?p.points+' pkt':p.points+'/2'));
      n.append(label);
      const note=E.isMaster(g)&&p.stageDone?'Ugotowane! +'+p.stageResult.score+' pkt':
        g.phase==='basket'?'Koszyk zakryty':p.active?E.recipes[p.active].name:p.options.length?'Wybiera danie':p.points>=2?'Gotowe!':'—';
      n.append(el('div','g-player-dish',note));
      const progress=el('div','g-player-progress');
      progress.setAttribute('aria-label',(E.isMaster(g)&&p.stageDone?8:p.collected.length)+' z 8 zdobytych składników');
      const recipeItems=p.active?E.recipes[p.active].ingredients:[];
      for(let i=0;i<8;i++){
        const filled=(E.isMaster(g)&&p.stageDone)||(recipeItems.length>0&&p.collected.includes(recipeItems[i]));
        const back=el('span','g-player-progress-card'+(filled?' filled':''));
        back.setAttribute('aria-label',filled?'Składnik zdobyty':'Składnik do zdobycia');
        back.title=filled?'Składnik zdobyty':'Składnik do zdobycia';
        progress.append(back);
      }
      n.append(progress,el('div','g-player-small',p.bot?'Komputer':p.id===id?'Ty':'Gracz'));
      if(p.gasBlocked||p.oversalted){
        const flags=el('div','g-player-flags');
        if(p.gasBlocked)flags.append(el('span','g-flag gas','Brak gazu'));
        if(p.oversalted)flags.append(el('span','g-flag salt','+ Sól'));
        n.append(flags);
      }
      roster.append(n);
    });
  }
  function renderLog(g){
    const panel=byId('gameLog');panel.replaceChildren();
    g.log.slice(0,6).forEach(message=>{const entry=el('div','g-log-entry',message);entry.title=message;panel.append(entry);});
  }
  function drawHand(p,container,showCount=true){
    if(showCount)container.append(titleBlock('Spiżarnia',p.hand.length+' składników'));
    if(!p.hand.length){container.append(el('p','g-empty','Brak składników w spiżarni.'));return;}
    const grouped=new Map();
    p.hand.forEach(i=>grouped.set(i,(grouped.get(i)||0)+1));
    const hand=el('div','g-hand');
    const types=grouped.size;
    hand.dataset.density=types>24?'dense':types>12?'medium':'normal';
    const cols=Math.min(8,types),portraitCols=Math.min(types,types>18?7:types>10?6:5);
    hand.style.setProperty('--hand-cols',cols);
    hand.style.setProperty('--hand-rows',Math.ceil(types/cols));
    hand.style.setProperty('--hand-cols-portrait',portraitCols);
    hand.style.setProperty('--hand-rows-portrait',Math.ceil(types/portraitCols));
    for(const [name,count] of grouped)hand.append(ingredient(name,null,true,!!p.gasBlocked&&E.missing(p).includes(name),count));
    container.append(hand);
  }
  function renderChoose(g,p,body){
    const box=el('section','g-choice');
    if(!p){box.append(el('h2','','Wybór dań'),el('p','g-note','Gracze wybierają zamówienia. Obserwujesz rozgrywkę.'));body.append(box);return;}
    if(p.active){box.append(el('h2','','Wybrano danie'),recipeFace(p),el('p','g-note','Oczekiwanie na wybór pozostałych kucharzy.'));body.append(box);return;}
    box.append(el('h2','','WYBIERZ SWOJE PIERWSZE DANIE'),el('p','g-note','Sprawdź startowe składniki i zdecyduj, które danie ugotujesz.'));
    const options=el('div','g-dish-choices');
    p.options.forEach(id=>{
      const r=E.recipes[id],matched=r.ingredients.filter(i=>p.hand.includes(i)).length;
      const choice=el('div','g-dish-choice');choice.append(cardImage(id),button('WYBIERZ · '+matched+'/8 składników',()=>perform({type:'choose',recipeId:id}),'g-btn gold'));
      options.append(choice);
    });
    box.append(options);const initial=el('section','g-start-hand');drawHand(p,initial,false);initial.prepend(titleBlock('Twoje składniki na start','5 składników · '+p.specials.length+' specjalne'));box.append(initial);body.append(box);
  }
  function masterHeading(g,heading){
    const header=el('div','g-master-heading');
    header.append(el('span','g-master-stage','Mistrz Kuchni · etap '+g.stage+'/3'),el('h2','',heading));
    return header;
  }
  function renderMasterBasket(g,p,body){
    const section=el('section','g-master-basket');
    section.append(masterHeading(g,'Tajemniczy koszyk'));
    section.append(el('p','g-note','Każdy kucharz otrzyma te same 5 składników. Odkryjcie je jednocześnie.'));
    const backs=el('div','g-basket-backs');
    for(let i=0;i<5;i++){
      const b=el('div','g-basket-back');b.setAttribute('aria-label','Zakryty składnik '+(i+1));backs.append(b);
    }
    section.append(backs);
    if(p)section.append(button('OTWÓRZ KOSZYK',()=>perform({type:'revealBasket'}),'g-btn gold g-master-reveal'));
    else section.append(el('p','g-note','Oczekiwanie na otwarcie koszyka przez gracza.'));
    section.append(el('p','g-note','5 tur na danie · 1 pkt za składnik · 5 pkt za ugotowanie · bonus za kolejność'));
    body.append(section);
  }
  function renderMasterChoose(g,p,body){
    const section=el('section','g-choice g-master-choice');
    section.append(masterHeading(g,E.stageName(g)));
    if(!p){
      section.append(el('p','g-note','Gracze wybierają dania. Obserwujesz turniej.'));body.append(section);return;
    }
    if(p.active){
      section.append(recipeFace(p),el('p','g-note','Wybrano '+E.recipes[p.active].name+'. Oczekiwanie na pozostałych kucharzy.'));
      body.append(section);return;
    }
    const prompt=g.stage===1?'Wszyscy odkryli ten sam koszyk. Wybierz jedną z trzech potraw.':
      g.stage===2?'Wspólne danie dnia i jednakowe składniki startowe. Potwierdź zamówienie.':
      'Ostatnie wyzwanie: wybierz potrawę z trzech propozycji i zdobądź jak najwięcej punktów.';
    section.append(el('p','g-note',prompt));
    const initial=el('section','g-start-hand g-master-start-hand');
    initial.append(titleBlock(g.stage===1?'Tajemniczy koszyk':'Składniki startowe',p.hand.length+' składników'));
    drawHand(p,initial,false);section.append(initial);
    const options=el('div','g-dish-choices g-master-dishes');
    p.options.forEach(id=>{
      const r=E.recipes[id],matched=r.ingredients.filter(i=>p.hand.includes(i)).length;
      const choice=el('div','g-dish-choice');
      choice.append(cardImage(id),button('WYBIERZ · '+matched+'/8',()=>perform({type:'choose',recipeId:id}),'g-btn gold'));
      options.append(choice);
    });
    section.append(options);body.append(section);
  }
  function renderMasterResults(g,p,body,final=false){
    const section=el('section','g-result g-master-results');
    const stage=g.stageHistory[g.stageHistory.length-1];
    if(final){
      section.append(el('h2','','ZŁOTY FARTUCH KUCHNJA'));
      const apron=el('img','g-master-apron');apron.src='./assets/fartuch.png';apron.alt='Złoty fartuch';section.append(apron);
      const winners=g.players.filter(q=>g.winners.includes(q.id));
      section.append(el('p','g-winner',winners.length===1?'Zwycięzca: '+winners[0].nick:'Remis: '+winners.map(q=>q.nick).join(', ')));
    }else section.append(masterHeading(g,'Wyniki: '+E.stageName(g)));
    const table=el('div','g-master-score-table');table.dataset.final=String(final);
    const head=el('div','g-master-score-row g-master-score-head');
    head.append(el('span','','Gracz'));
    if(final){
      for(let i=1;i<=3;i++)head.append(el('span','','Etap '+i));
    }else{
      head.append(el('span','','Składniki'),el('span','','Danie'),el('span','','Bonus'),el('span','','Etap'));
    }
    head.append(el('span','','Razem'));table.append(head);
    const sorted=[...g.players].sort((a,b)=>b.points-a.points);
    sorted.forEach((q,i)=>{
      const rank=1+sorted.filter(x=>x.points>q.points).length;
      const row=el('div','g-master-score-row'+(rank===1?' g-master-leader':''));row.dataset.rank=String(rank);
      row.append(el('strong','g-master-rank',rank+'. '+q.nick));
      if(final){
        for(const entry of g.stageHistory){
          const r=entry.results.find(x=>x.id===q.id);row.append(el('span','',String(r?.score??0)));
        }
      }else{
        const r=stage.results.find(x=>x.id===q.id);
        row.append(el('span','',String(r.ingredients)),el('span','',r.cooked?'+5':'0'),el('span','',r.bonus?'+'+r.bonus:'0'),el('strong','',String(r.score)));
      }
      row.append(el('strong','g-master-total',q.points+' pkt'));table.append(row);
    });
    section.append(table);
    if(!final){
      const human=g.players.filter(q=>!q.bot),waiting=human.length-g.stageAcks.length;
      section.append(el('p','g-note','Punkty są sumowane. Następny etap: '+E.MASTER_STAGES[g.stage]+'.'));
      if(p){
        const ack=g.stageAcks.includes(p.id);
        section.append(button(ack?'OCZEKIWANIE NA GRACZY ('+waiting+')':'NASTĘPNY ETAP',()=>perform({type:'nextStage'}),'g-btn gold g-master-next',ack));
      }
    }else section.append(el('p','g-note','Gospodarz może wrócić do poczekalni i wybrać kolejny tryb.'));
    body.append(section);
  }
  function makeSelect(options,label){
    const field=el('label','g-modal-field');field.append(el('span','',label));
    const sel=el('select');options.forEach(o=>{const op=el('option','',o.label);op.value=String(o.value);sel.append(op);});
    field.append(sel);return {field,sel};
  }
  function showForm(heading,description,selectSpecs,checkSpec,build){
    closeModal();const content=byId('modalContent');byId('modalHeading').textContent=heading;
    if(description)content.append(el('p','g-note',description));
    const form=el('form','g-modal-form');
    const sels={};
    for(const spec of selectSpecs||[]){
      const {field,sel}=makeSelect(spec.options,spec.label);sels[spec.key]=sel;form.append(field);
    }
    let checks=[];
    if(checkSpec){
      const group=el('div','g-check-group');group.append(el('h3','',checkSpec.label));
      const list=el('div','g-check-list');
      checkSpec.items.forEach((item,index)=>{
        const label=el('label','g-check-option'),check=el('input');check.type='checkbox';check.value=String(index);checks.push(check);label.append(check,el('span','',item));list.append(label);
      });group.append(list);form.append(group);
    }
    const error=el('p','g-modal-error','');const b=el('button','g-btn gold','ZATWIERDŹ');b.type='submit';form.append(error,b);
    const seq=snapshot.game.seq;
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const values=Object.fromEntries(Object.entries(sels).map(([k,v])=>[k,v.value]));
      const selected=checks.map((v,i)=>v.checked?i:-1).filter(i=>i>=0);
      if(checkSpec&&selected.length!==checkSpec.count){error.textContent='Wybierz dokładnie '+checkSpec.count+' karty.';return;}
      perform(build(values,selected),seq);
    });
    content.append(form);byId('gameModal').hidden=false;
  }
  const opts=items=>items.map(item=>({value:item,label:item}));
  const indexOpts=items=>items.map((item,index)=>({value:index,label:item}));
  function supplier(g,p){
    const options=opts(E.missing(p).filter(i=>!p.hand.includes(i)));
    if(E.canBuyNeutralizer(g,p))options.push({value:'__neutralizator',label:'Neutralizator (dostępne: '+g.neutralizerStock+')'});
    showForm('Dostawca','Oddaj dwa składniki za zamówienie. Wymiana 2 za 1 jest dostępna tylko raz na dany przepis, także przy zakupie Neutralizatora.',[{key:'want',label:'Zamów',options}],{label:'Oddaj 2 składniki',items:p.hand,count:2},(v,indices)=>v.want==='__neutralizator'?{type:'buyNeutralizer',indices}:{type:'supplier',want:v.want,indices});
  }
  function trade(g,p){
    showForm('Handel publiczny','Wystaw składnik dla wszystkich. Pierwszy chętny może przyjąć ofertę. Wystawienie kosztuje jedną akcję. Nie blokuje gry.',[
      {key:'offer',label:'Oddaj',options:indexOpts(p.hand)},
      {key:'want',label:'Chcesz otrzymać',options:opts(E.missing(p))}
    ],null,v=>({type:'trade',index:Number(v.offer),want:v.want}));
  }
  function showSteal(g,p,key){
    const a=E.specials[key],targets=E.targets(g,p,key);
    if(!targets.length)return;
    closeModal();const content=byId('modalContent');byId('modalHeading').textContent=a.name;
    content.append(el('p','g-note',a.description+' Wybierz przeciwnika i konkretną kartę.'));
    const form=el('form','g-modal-form');
    const {field,sel}=makeSelect(targets.map(q=>({value:q.id,label:q.nick+' · '+(key==='zabierz'?q.collected.length+'/8 w przepisie':q.hand.length+' w spiżarni')})),'Przeciwnik');
    sel.value=targets[0].id;form.append(field);
    const list=el('div','g-steal-grid');
    list.setAttribute('aria-label','Składniki przeciwnika');
    const selectedText=el('p','g-steal-selected','Wskaż kartę, którą chcesz zabrać.');
    const submit=el('button','g-btn gold','ZABIERZ WYBRANĄ KARTĘ');submit.type='submit';submit.disabled=true;
    let selected=-1;const seq=snapshot.game.seq;
    const itemsFor=q=>key==='zabierz'?q.collected:q.hand;
    function showItems(){
      const q=targets.find(q=>q.id===sel.value);
      selected=-1;submit.disabled=true;list.replaceChildren();
      selectedText.textContent='Wskaż kartę, którą chcesz zabrać.';
      if(!q)return;
      const items=itemsFor(q),grouped=new Map();
      items.forEach((name,index)=>{
        if(grouped.has(name))grouped.get(name).count++;
        else grouped.set(name,{index,count:1});
      });
      const cards=[];
      for(const [name,{index,count}] of grouped){
        const b=ingredient(name,()=>{
          selected=index;submit.disabled=false;selectedText.textContent='Wybrano: '+name;
          for(const c of cards){
            c.className='ingredient-card'+(c===b?' g-steal-chosen':'');
            c.setAttribute('aria-pressed',String(c===b));
          }
        },true,false,count);
        b.setAttribute('aria-pressed','false');cards.push(b);list.append(b);
      }
    }
    sel.addEventListener('change',showItems);
    form.append(list,selectedText,submit);
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const q=targets.find(q=>q.id===sel.value);
      if(!q||selected<0||selected>=itemsFor(q).length)return;
      perform({type:'special',special:key,target:q.id,index:selected},seq);
    });
    content.append(form);showItems();byId('gameModal').hidden=false;
  }
  function playSpecial(g,p,key){
    const a=E.specials[key];const action={type:'special',special:key};
    if(key==='dostawa'||key==='przecena'){
      const selections=[{key:'want',label:'Brakujący składnik',options:opts(E.missing(p))}];
      if(key==='przecena')selections.push({key:'give',label:'Oddaj składnik',options:indexOpts(p.hand)});
      showForm(a.name,a.description,selections,null,v=>({...action,want:v.want,index:Number(v.give)}));
    }else if(key==='promocja'){
      showForm(a.name,a.description,[],{label:'Wybierz 2 składniki z targu',items:g.market,count:2},(v,indices)=>({...action,indices}));
    }else if(key==='kradziez'||key==='zabierz'){
      showSteal(g,p,key);
    }else if(['gaz','przesolona'].includes(key)){
      showForm(a.name,a.description,[{key:'target',label:'Przeciwnik',options:E.targets(g,p,key).map(q=>({value:q.id,label:q.nick+(q.active?' ('+q.collected.length+'/8)':'')}))}],null,v=>({...action,target:v.target}));
    }else showForm(a.name,a.description,[],null,()=>action);
  }
  function renderTrade(g,p,body){
    if(!g.offers.length)return;
    const table=el('section','g-trade-table');
    table.setAttribute('aria-label','Publiczne oferty handlu');
    table.style.setProperty('--offers',g.offers.length);table.style.setProperty('--offers-mobile',Math.min(2,g.offers.length));
    for(const o of g.offers){
      const from=E.player(g,o.from);
      const card=el('div','g-trade-card');
      const info=el('div','g-trade-info');
      info.append(el('strong','',from.nick+' · oferta'),el('span','g-trade-pair',o.offer+' ↔ '+o.want));
      card.append(info);
      if(p?.id===o.from)card.append(button('WYCOFAJ',()=>perform({type:'cancelTrade',offerId:o.id}),'g-btn'));
      else if(p)card.append(button('ZAMIEŃ',()=>perform({type:'tradeAccept',offerId:o.id}),'g-btn gold',!E.canAcceptOffer(g,p,o)));
      table.append(card);
    }
    body.append(table);
  }
  function renderGame(g,p,body){
    renderTrade(g,p,body);
    const active=E.current(g);
    const myTurn=p?.id===active.id;
    const canAct=myTurn&&g.actions>0&&!E.ready(p);
    const board=el('div','g-board');
    // Poziome i pionowe układy telefonu mają niezależną liczbę wierszy.
    // Uwzględniamy typy, nie egzemplarze: duplikaty nadal mają licznik sztuk.
    const handTypes=p?new Set(p.hand).size:0;
    const landscapeCols=handTypes>16?10:8;
    board.style.setProperty('--phone-hand-rows',Math.max(1,Math.ceil(handTypes/8)));
    board.style.setProperty('--phone-hand-cols-landscape',landscapeCols);
    board.style.setProperty('--phone-hand-rows-landscape',Math.max(1,Math.ceil(handTypes/landscapeCols)));
    board.dataset.handTypes=String(handTypes);
    const recipe=el('section','g-recipe-panel');
    if(p?.active){
      recipe.append(titleBlock('Twoje danie',p.collected.length+'/8'+(p.oversalted?' + sól':'')));
      recipe.append(recipeFace(p));
      if(p.oversalted){
        const warning=el('div','g-salt-warning');
        const art=el('img');art.src='./assets/specjalne/przesolona.webp';art.alt='';
        warning.append(art,el('div','','PRZESOLONA! +1 sól. Potrzebny Neutralizator.'));
        recipe.append(warning);
      }
      if(p.gasBlocked)recipe.append(el('div','g-gas-warning','BRAK GAZU · zbierasz do spiżarni. Potrzebny specjalista.'));
      recipe.dataset.effects=String(Number(!!p.gasBlocked)+Number(!!p.oversalted));

      const cook=button('UGOTUJ DANIE',()=>perform({type:'cook'}),'g-btn finish',!myTurn||!E.ready(p));
      recipe.append(cook);
      if(p.cooked.length)recipe.append(el('p','g-cooked-note','Ugotowane: '+p.cooked.map(r=>E.recipes[r].name).join(', ')));
    }else if(p&&E.isMaster(g)&&p.stageDone){
      recipe.append(titleBlock('Danie gotowe','+'+p.stageResult.score+' pkt'));
      const id=p.stageResult.recipeId;
      recipe.append(recipeFace({active:id,collected:[...E.recipes[id].ingredients]}));
      recipe.append(el('p','g-note g-master-done','Pozostali kucharze kończą etap.'));
    }else{
      recipe.append(titleBlock(p?'Twoje danie':'Obserwator'));
      recipe.append(el('p','g-note',p?'Ukończyłeś(-aś) swoje zamówienia.':'Obserwujesz rozgrywkę.'));
    }
    const market=el('section','g-market-panel');const marketHeader=titleBlock('Targ',g.market.length+' kart');
    const shuffle=button(p?.marketShuffleUsed?'✓ WYKORZYSTANO':'⟳ PRZEMIESZAJ · 1/1',()=>perform({type:'shuffleMarket'}),'g-btn g-shuffle',!canAct||!E.canShuffleMarket(g,p));
    shuffle.title=p?.marketShuffleUsed?'Limit przemieszania został wykorzystany.':'Wymień wszystkie odkryte karty. Koszt: 1 akcja; raz na grę.';
    const shuffleArt=el('img','g-shuffle-art');shuffleArt.src='./assets/specjalne/targ.webp';shuffleArt.alt='';shuffleArt.draggable=false;
    shuffle.prepend(shuffleArt);
    marketHeader.append(shuffle);market.append(marketHeader);
    const marketGrid=el('div','g-market-grid');
    g.market.forEach((i,index)=>marketGrid.append(ingredient(i,()=>perform({type:'market',index}),canAct,p&&E.missing(p).includes(i))));
    market.append(marketGrid);
    const actions=el('div','g-actions');
    const drawButton=button('DOBIERZ KARTĘ',()=>perform({type:'draw'}),'g-btn gold',!canAct||!E.canDraw(g));
    drawButton.title='Losowa karta: składnik lub karta specjalna (20% szans, jeśli dostępna).';
    actions.append(drawButton,
      button(p?.supplierUsed?'DOSTAWCA · 0/1':'DOSTAWCA · 2 za 1',()=>supplier(g,p),'g-btn',!canAct||!E.canSupplier(g,p)),
      button('HANDEL',()=>trade(g,p),'g-btn',!canAct||!p?.hand.length||g.tradeUsed||!E.missing(p).length),
      button('ZAKOŃCZ TURĘ',()=>perform({type:'end'}),'g-btn end',!myTurn||E.ready(p)));
    market.append(actions);
    board.append(recipe,market);
    if(p){
      const pantry=el('section','g-pantry-panel');drawHand(p,pantry);board.append(pantry);
      const spec=el('section','g-special-panel');spec.append(titleBlock('Karty specjalne',String(p.specials.length)));
      if(p.gasBlocked||p.oversalted){
        const rewards=el('div','g-rewards');
        for(const [key,needed] of [['specjalista',p.gasBlocked],['neutralizator',p.oversalted]]){
          if(!needed||p.specials.includes(key))continue;
          const name=key==='specjalista'?'Specjalista':'Neutralizator';
          const r=button('▶ '+name,()=>startReward(key),'g-btn g-reward-btn',!E.canReward(g,p,key));
          r.title=E.canReward(g,p,key)?'Obejrzyj reklamę testową i odbierz kartę '+name+'.':'Karta chwilowo niedostępna.';
          const icon=el('img');icon.src='./assets/specjalne/'+key+'.webp';icon.alt='';r.prepend(icon);
          rewards.append(r);
        }
        if(rewards.children.length)spec.append(rewards);
      }
      const row=el('div','g-special-row');
      const grouped=new Map();
      for(const key of p.specials)grouped.set(key,(grouped.get(key)||0)+1);
      const n=grouped.size;
      const cols=n>6?3:2;
      row.style.setProperty('--special-cols',cols);
      row.style.setProperty('--special-rows',Math.max(1,Math.ceil(n/cols)));
      row.dataset.count=String(n);
      row.dataset.density=n>6?'dense':n>3?'medium':'normal';
      for(const [key,count] of grouped){
        const info=E.specials[key];
        const unavailable=key==='ochrona'||!canAct||g.specialUsed||
          key==='przecena'&&(!p.hand.length||!E.missing(p).length)||key==='dostawa'&&!E.missing(p).length||key==='promocja'&&g.market.length<2||
          key==='nowa'&&!E.canShuffleMarket(g,p)||
          (['kradziez','gaz','zabierz','przesolona'].includes(key)&&!E.targets(g,p,key).length)||key==='neutralizator'&&!p.oversalted||key==='specjalista'&&!p.gasBlocked;
        const b=button('',()=>playSpecial(g,p,key),'g-special-btn',unavailable);
        b.dataset.special=key;
        b.title=info.name+' — '+info.description+(count>1?' (×'+count+')':'');
        b.setAttribute('aria-label',b.title);
        const art=el('img','g-special-art');
        art.src='./assets/specjalne/'+key+'.webp';art.alt='';art.draggable=false;
        const name=el('strong','g-special-name');name.append(el('span','',info.name));
        const detail=el('small','g-special-description');detail.append(el('span','',info.description));
        b.append(art,name,detail);
        if(count>1)b.append(el('span','g-special-count','×'+count));
        row.append(b);
      }
      if(!p.specials.length)row.append(el('p','g-empty','Brak kart specjalnych.'));
      spec.append(row);board.append(spec);
    }
    body.append(board);
  }
  function renderFinished(g,body){
    const n=el('section','g-result');n.append(el('h2','','KONIEC GRY'));
    const winners=g.players.filter(p=>g.winners.includes(p.id));n.append(el('p','g-winner',winners.length===1?'Zwycięzca: '+winners[0].nick:'Remis: '+winners.map(p=>p.nick).join(', ')));
    [...g.players].sort((a,b)=>b.points-a.points).forEach(p=>{
      const row=el('div','g-result-row');row.append(el('strong','',p.nick),el('span','',p.points+' / 2 dań'));
      n.append(row);
    });
    n.append(el('p','g-note','Gospodarz może wrócić do poczekalni i uruchomić kolejną rozgrywkę.'));body.append(n);
  }
  function render(room,s){
    snapshot=room;viewer=s;const g=room.game;
    const p=E.player(g,s.id);
    if(ad&&(ad.code!==room.code||ad.startedAt!==room.startedAt||ad.id!==s.id||!E.canReward(g,p,ad.key)))closeReward();
    byId('gameScreen').hidden=false;byId('gameScreen').dataset.phase=g.phase;byId('gameScreen').dataset.mode=E.isMaster(g)?'master':'classic';byId('gameNick').textContent=s.nick;byId('gameRoomCode').textContent=room.code;
    byId('gameBack').hidden=room.host!==s.id;byId('gameFeedback').hidden=true;closeModal();
    renderRoster(g,s.id);renderLog(g);
    const turn=byId('gameTurn');turn.replaceChildren();
    if(g.phase==='basket')turn.append(el('strong','','Etap 1/3 · Tajemniczy koszyk'));
    else if(g.phase==='choose')turn.append(el('strong','',E.isMaster(g)?'Etap '+g.stage+'/3 · '+E.stageName(g):'Wybór pierwszego dania'),el('span','',g.players.filter(x=>x.active).length+'/'+g.players.length+' gotowych'));
    else if(g.phase==='play'){
      const current=E.current(g);
      const round=el('span','g-round',E.isMaster(g)?'Etap '+g.stage+'/3 · Tura '+g.round+'/'+g.stageLimit:'Runda '+g.round);
      if(E.isMaster(g))round.title=E.stageName(g);
      turn.append(round,el('strong','g-active-turn',current.id===s.id?'TWOJA TURA':'Gra: '+current.nick),el('span','g-action-count','Akcje: '+g.actions));
      if(g.endAfterRound)turn.append(el('span','g-last-round','Ostatnia runda'));
    }else turn.append(el('strong','',g.phase==='stageResult'?'Etap '+g.stage+'/3 zakończony':'Rozgrywka zakończona'));
    const body=byId('gameBody');body.replaceChildren();
    if(g.phase==='basket')renderMasterBasket(g,p,body);
    else if(g.phase==='choose'){if(E.isMaster(g))renderMasterChoose(g,p,body);else renderChoose(g,p,body);}
    else if(g.phase==='play')renderGame(g,p,body);
    else if(g.phase==='stageResult')renderMasterResults(g,p,body);
    else if(E.isMaster(g))renderMasterResults(g,p,body,true);
    else renderFinished(g,body);
    schedule(g);
  }
  function bind(){
    byId('modalClose').addEventListener('click',closeModal);
    byId('rewardCancel').addEventListener('click',closeReward);
    byId('rewardClaim').addEventListener('click',claimReward);
    byId('gameModal').addEventListener('click',event=>{if(event.target===byId('gameModal'))closeModal();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(ad)closeReward();else if(!byId('gameModal').hidden)closeModal();}});
    byId('gameBack').addEventListener('click',()=>{
      if(snapshot?.game?.phase!=='finished'&&!confirm('Przerwać rozgrywkę i wrócić do poczekalni?'))return;
      withRoomLock(backToWaiting);
    });
    byId('gameLeave').addEventListener('click',()=>{if(confirm('Opuścić pokój?'))withRoomLock(leaveRoom);});
  }
  return {render,stop,bind};
})();
