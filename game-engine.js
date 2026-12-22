'use strict';
const KuchnJAGame = (() => {
  const recipes = Object.fromEntries(KUCHNJA_RECIPES.map(r=>[r.id,r]));
  const frequency = {};
  KUCHNJA_RECIPES.forEach(r=>r.ingredients.forEach(i=>frequency[i]=(frequency[i]||0)+1));
  const specials = {
    promocja:{name:'Promocja',description:'Weź dwa wybrane składniki z targu.'},
    dostawa:{name:'Dostawa ekspresowa',description:'Weź wybrany brakujący składnik.'},
    pomoc:{name:'Pomoc kucharza',description:'Zyskaj jedną dodatkową akcję. Nie zużywa akcji.'},
    nowa:{name:'Nowa dostawa',description:'Wymień wszystkie karty targu bez utraty akcji.'},
    kradziez:{name:'Podkradanie',description:'Zabierz losowy składnik ze spiżarni przeciwnika.'},
    ochrona:{name:'Ochrona spiżarni',description:'Automatycznie chroni spiżarnię przed jednym podkradaniem.'},
    przecena:{name:'Przecena',description:'Oddaj jeden zbędny składnik za wybrany brakujący.'}
  };
  const GOAL=2, MARKET=8;
  function shuffle(arr) {
    for(let i=arr.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];}
    return arr;
  }
  function player(g,id){return g.players.find(p=>p.id===id);}
  function current(g){return g.players[g.turnIndex];}
  function missing(p){return p.active ? recipes[p.active].ingredients.filter(i=>!p.collected.includes(i)) : [];}
  function ready(p){return !!p.active && missing(p).length===0;}
  function log(g,message){g.log.unshift(message);g.log=g.log.slice(0,40);}
  function draw(g){if(!g.deck.length && g.discard.length)g.deck=shuffle(g.discard.splice(0));return g.deck.pop()||null;}
  function refill(g){while(g.market.length<MARKET){const item=draw(g);if(!item)break;g.market.push(item);}}
  function canRefreshMarket(g){return g.deck.length+g.discard.length>0;}
  function refreshMarket(g){
    if(!canRefreshMarket(g))return false;
    // Dotychczasowe karty odkładamy na bok: nowy targ w pierwszej kolejności
    // dostaje inne egzemplarze z talii i odrzutów.
    const old=g.market.splice(0);
    refill(g);
    if(g.market.length<MARKET){
      g.discard.push(...old);
      refill(g);
    }else g.discard.push(...old);
    return true;
  }
  function addSpecial(g,p){if(!g.specialDeck.length && g.specialDiscard.length)g.specialDeck=shuffle(g.specialDiscard.splice(0));const s=g.specialDeck.pop();if(s)p.specials.push(s);}
  function gain(p,item){
    if(!item)return;
    if(missing(p).includes(item))p.collected.push(item);
    else p.hand.push(item);
  }
  function assign(p,id){
    p.active=id||null;p.collected=[];
    const hand=p.hand.splice(0);hand.forEach(i=>gain(p,i));
  }
  function nextTurn(g){
    if(g.phase!=='play')return;
    if(g.turnIndex===g.players.length-1 && g.endAfterRound){
      g.phase='finished';
      const max=Math.max(...g.players.map(p=>p.points));
      g.winners=g.players.filter(p=>p.points===max).map(p=>p.id);
      g.actions=0;g.pendingTrade=null;
      log(g,'Koniec rozgrywki. '+g.players.filter(p=>g.winners.includes(p.id)).map(p=>p.nick).join(', ')+' — '+max+' gotowe dania.');
      return;
    }
    g.turnIndex=(g.turnIndex+1)%g.players.length;
    if(g.turnIndex===0)g.round++;
    g.actions=2;g.specialUsed=false;g.tradeUsed=false;g.pendingTrade=null;
    g.turnNumber++;
    log(g,'Tura: '+current(g).nick);
  }
  function consume(g,p,cost=1){
    g.actions-=cost;
    if(g.actions<=0 && !ready(p))nextTurn(g);
  }
  function choose(g,id,recipeId){
    if(g.phase!=='choose')return 'Wybór dań został zakończony.';
    const p=player(g,id);
    if(!p||p.active||!p.options.includes(recipeId))return 'Nieprawidłowy wybór dania.';
    const unused=p.options.filter(x=>x!==recipeId);g.dishDeck.push(...unused);shuffle(g.dishDeck);
    p.options=[];assign(p,recipeId);log(g,p.nick+' wybrał(a): '+recipes[recipeId].name+'.');
    if(g.players.every(x=>x.active)){g.phase='play';g.turnIndex=0;g.round=1;g.actions=2;g.turnNumber=1;log(g,'Rozgrywka rozpoczęta. Pierwsza tura: '+current(g).nick+'.');}
    g.seq++;
    return null;
  }
  function newGame(seats){
    if(seats.length<3||seats.length>6)throw Error('Gra wymaga 3–6 uczestników.');
    const g={version:1,seq:0,phase:'choose',players:shuffle(seats.map(s=>({id:s.id,nick:s.nick,bot:s.bot===true,hand:[],collected:[],active:null,options:[],points:0,cooked:[],specials:[]}))),deck:shuffle(Object.entries(frequency).flatMap(([name,n])=>Array(Math.max(2,n)).fill(name))),discard:[],market:[],dishDeck:shuffle(KUCHNJA_RECIPES.map(r=>r.id)),specialDeck:shuffle(Object.keys(specials).flatMap(k=>[k,k])),specialDiscard:[],turnIndex:0,round:0,turnNumber:0,actions:0,specialUsed:false,tradeUsed:false,pendingTrade:null,endAfterRound:false,winners:[],log:[]};
    for(const p of g.players){
      for(let i=0;i<5;i++){const item=draw(g);if(item)p.hand.push(item);}
      p.options=[g.dishDeck.pop(),g.dishDeck.pop()];
      addSpecial(g,p);
    }
    refill(g);
    for(const p of g.players.filter(x=>x.bot)){
      const score=id=>recipes[id].ingredients.filter(i=>p.hand.includes(i)).length;
      const best=[...p.options].sort((a,b)=>score(b)-score(a))[0];
      choose(g,p.id,best);
    }
    return g;
  }
  function takeMarket(g,p,i){
    if(!Number.isInteger(i)||i<0||i>=g.market.length)return null;
    const item=g.market.splice(i,1)[0];gain(p,item);refill(g);return item;
  }
  function removeHand(p,indices){
    const unique=[...new Set(indices)];
    if(unique.length!==indices.length||unique.some(i=>!Number.isInteger(i)||i<0||i>=p.hand.length))return null;
    const items=unique.map(i=>p.hand[i]);
    unique.sort((a,b)=>b-a).forEach(i=>p.hand.splice(i,1));return items;
  }
  function requested(g,name){
    // Dostawca najpierw korzysta z istniejących kart, a jeśli wszystkie egzemplarze są zajęte,
    // realizuje zamówienie z hurtowni. W ten sposób nie można zablokować gotowania na zawsze.
    for(const list of [g.deck,g.discard,g.market]){
      const i=list.indexOf(name);
      if(i>=0){list.splice(i,1);if(list===g.market)refill(g);return name;}
    }
    return name;
  }
  function cook(g,p){
    if(!ready(p))return 'Brakuje składników.';
    const id=p.active;p.cooked.push(id);p.points++;
    g.discard.push(...p.collected);p.collected=[];p.active=null;
    log(g,p.nick+' ugotował(a) '+recipes[id].name+'! ('+p.points+'/'+GOAL+')');
    if(p.points>=GOAL){g.endAfterRound=true;nextTurn(g);return null;}
    const next=g.dishDeck.pop();
    if(next)assign(p,next);
    else {
      // Przy 12 daniach i maksymalnie 6 graczach wystarcza do pierwszego zwycięstwa.
      // Awaryjnie uzupełniamy z przepisów nieaktywnych, aby nie zatrzymać gry.
      const options=Object.keys(recipes).filter(r=>!g.players.some(x=>x.active===r)&&!p.cooked.includes(r));
      assign(p,shuffle(options)[0]||null);
    }
    addSpecial(g,p);
    if(g.actions<=0&&!ready(p))nextTurn(g);
    return null;
  }
  function resolveTrade(g,id,accept){
    const t=g.pendingTrade;
    if(!t||t.to!==id)return 'Nie ma oferty wymiany dla tego gracza.';
    const from=player(g,t.from),to=player(g,t.to);
    g.pendingTrade=null;
    if(!accept){log(g,to.nick+' odrzucił(a) wymianę.');return null;}
    const i=from.hand.indexOf(t.offer),j=to.hand.indexOf(t.want);
    if(i<0||j<0){log(g,'Wymiana nieaktualna — brakuje składnika.');return null;}
    from.hand.splice(i,1);to.hand.splice(j,1);gain(from,t.want);gain(to,t.offer);
    log(g,from.nick+' wymienił(a) '+t.offer+' na '+t.want+' z '+to.nick+'.');
    consume(g,from);return null;
  }
  function special(g,p,a){
    const type=a.special, index=p.specials.indexOf(type);
    if(index<0||type==='ochrona')return 'Nie masz tej karty do zagrania.';
    if(g.specialUsed)return 'W tej turze użyto już karty specjalnej.';
    if(g.actions<=0)return 'Brak akcji.';
    if(type==='promocja'){
      const ids=a.indices;
      if(!Array.isArray(ids)||ids.length!==2||new Set(ids).size!==2||ids.some(i=>!Number.isInteger(i)||i<0||i>=g.market.length))return 'Wybierz dwa pola targu.';
      const taken=[...ids].sort((a,b)=>b-a).map(i=>g.market.splice(i,1)[0]);taken.forEach(i=>gain(p,i));refill(g);
    }else if(type==='dostawa'){
      if(!missing(p).includes(a.want))return 'Wybierz brakujący składnik.';
      gain(p,requested(g,a.want));
    }else if(type==='pomoc'){
      g.actions++;
    }else if(type==='nowa'){
      if(!refreshMarket(g))return 'Nie ma innych kart do wystawienia na targu.';
    }else if(type==='kradziez'){
      const victim=player(g,a.target);
      if(!victim||victim===p||!victim.hand.length)return 'Przeciwnik nie ma wolnych składników.';
      const guard=victim.specials.indexOf('ochrona');
      if(guard>=0){victim.specials.splice(guard,1);g.specialDiscard.push('ochrona');log(g,victim.nick+' użył(a) ochrony spiżarni.');}
      else {const i=Math.floor(Math.random()*victim.hand.length), item=victim.hand.splice(i,1)[0];gain(p,item);log(g,p.nick+' zabrał(a) '+item+' ze spiżarni '+victim.nick+'.');}
    }else if(type==='przecena'){
      if(!missing(p).includes(a.want))return 'Wybierz brakujący składnik.';
      const removed=removeHand(p,[a.index]);if(!removed)return 'Wybierz składnik do oddania.';
      g.discard.push(...removed);gain(p,requested(g,a.want));
    }else return 'Nieznana karta specjalna.';
    p.specials.splice(index,1);g.specialDiscard.push(type);g.specialUsed=true;log(g,p.nick+' zagrał(a) '+specials[type].name+'.');
    if(type!=='pomoc'&&type!=='nowa')consume(g,p);
    return null;
  }
  function act(g,id,a){
    const p=player(g,id);
    if(!p)return 'Nie jesteś uczestnikiem rozgrywki.';
    if(!a||!a.type)return 'Nieprawidłowa akcja.';
    if(a.type==='choose')return choose(g,id,a.recipeId);
    if(g.phase!=='play')return 'Rozgrywka nie jest w toku.';
    if(a.type==='tradeResponse'){
      const e=resolveTrade(g,id,a.accept===true);if(!e)g.seq++;return e;
    }
    if(current(g).id!==id)return 'Teraz gra inny kucharz.';
    if(g.pendingTrade){
      if(a.type==='cancelTrade'&&g.pendingTrade.from===id){g.pendingTrade=null;log(g,p.nick+' wycofał(a) ofertę.');g.seq++;return null;}
      return 'Najpierw zakończ wymianę.';
    }
    let error = null;
    if(a.type==='cook')error=cook(g,p);
    else if(a.type==='end'){
      if(ready(p))return 'Najpierw ugotuj kompletne danie.';
      nextTurn(g);
    }
    else if(g.actions<=0)return 'Brak akcji w tej turze.';
    else if(ready(p))return 'Masz komplet składników — ugotuj danie.';
    else if(a.type==='market'){
      const item=takeMarket(g,p,a.index);
      if(!item)return 'To miejsce targu jest puste.';
      log(g,p.nick+' wziął(a) z targu: '+item+'.');consume(g,p);
    }else if(a.type==='shuffleMarket'){
      if(!refreshMarket(g))return 'Nie ma innych kart do wystawienia na targu.';
      log(g,p.nick+' przemieszał(a) karty na targu.');consume(g,p);
    }else if(a.type==='draw'){
      const item=draw(g);
      if(!item)return 'Talia jest pusta.';
      gain(p,item);log(g,p.nick+' dobrał(a) składnik.');consume(g,p);
    }else if(a.type==='supplier'){
      if(!missing(p).includes(a.want))return 'Wybierz brakujący składnik.';
      if(!Array.isArray(a.indices)||a.indices.length!==2)return 'Wybierz dokładnie dwa składniki.';
      const items=removeHand(p,a.indices);
      if(!items)return 'Nieprawidłowe składniki do wymiany.';
      g.discard.push(...items);gain(p,requested(g,a.want));log(g,p.nick+' zamówił(a) '+a.want+' u dostawcy.');consume(g,p);
    }else if(a.type==='trade'){
      if(g.tradeUsed)return 'W tej turze złożono już ofertę.';
      const to=player(g,a.target),offer=p.hand[a.index];
      if(!to||to===p||!offer||!missing(p).includes(a.want)||a.want===offer)return 'Nieprawidłowa oferta wymiany.';
      g.tradeUsed=true;g.pendingTrade={from:p.id,to:to.id,offer,want:a.want};
      log(g,p.nick+' proponuje wymianę '+offer+' za '+a.want+'.');
      if(to.bot){
        const accept=to.hand.includes(a.want)&&(missing(to).includes(offer)||to.hand.length>=3||Math.random()<0.45);
        resolveTrade(g,to.id,accept);
      }
    }else if(a.type==='special')error=special(g,p,a);
    else return 'Nieznana akcja.';
    if(!error)g.seq++;
    return error;
  }
  function botAction(g){
    if(g.phase!=='play'||g.pendingTrade)return null;
    const p=current(g);if(!p.bot)return null;
    if(ready(p))return {type:'cook'};
    if(g.actions<=0)return {type:'end'};
    const needs=missing(p);
    const target=[...needs].sort((a,b)=>frequency[a]-frequency[b])[0];
    const good=g.market.map((item,i)=>needs.includes(item)?i:-1).filter(i=>i>=0);
    if(!g.specialUsed){
      if(p.specials.includes('pomoc'))return {type:'special',special:'pomoc'};
      if(p.specials.includes('promocja')&&good.length>=2)return {type:'special',special:'promocja',indices:good.slice(0,2)};
      if(p.specials.includes('dostawa')&&target)return {type:'special',special:'dostawa',want:target};
      if(p.specials.includes('przecena')&&p.hand.length&&target)return {type:'special',special:'przecena',index:0,want:target};
      if(p.specials.includes('kradziez')&&g.players.some(q=>q!==p&&q.hand.length)){
        const q=g.players.filter(q=>q!==p&&q.hand.length).sort((a,b)=>b.hand.length-a.hand.length)[0];
        return {type:'special',special:'kradziez',target:q.id};
      }
      if(p.specials.includes('nowa')&&!good.length&&canRefreshMarket(g))return {type:'special',special:'nowa'};
    }
    if(good.length)return {type:'market',index:good.sort((a,b)=>frequency[g.market[a]]-frequency[g.market[b]])[0]};
    if(p.hand.length>=2&&target)return {type:'supplier',indices:[0,1],want:target};
    if(g.actions===2&&g.market.length>=4&&canRefreshMarket(g)&&Math.random()<0.3)return {type:'shuffleMarket'};
    if(g.deck.length||g.discard.length)return {type:'draw'};
    if(g.market.length)return {type:'market',index:0};
    return {type:'end'};
  }
  return {recipes,frequency,specials,GOAL,newGame,act,current,player,missing,ready,botAction,canRefreshMarket};
})();
