'use strict';
const KuchnJAGame = (() => {
  const recipes = Object.fromEntries(KUCHNJA_RECIPES.map(r=>[r.id,r]));
  const frequency = {};
  KUCHNJA_RECIPES.forEach(r=>r.ingredients.forEach(i=>frequency[i]=(frequency[i]||0)+1));
  const specials = {
    promocja:{name:'Promocja',description:'Weź dwa wybrane składniki z targu.'},
    dostawa:{name:'Dostawa ekspresowa',description:'Weź wybrany brakujący składnik.'},
    pomoc:{name:'Pomoc kucharza',description:'Zyskaj jedną dodatkową akcję. Nie zużywa akcji.'},
    nowa:{name:'Nowa dostawa',description:'Wykorzystaj swoje jedyne przemieszanie targu bez utraty akcji.'},
    kradziez:{name:'Podkradanie',description:'Zabierz wybrany składnik ze spiżarni przeciwnika.'},
    ochrona:{name:'Ochrona spiżarni',description:'Automatycznie chroni spiżarnię przed jednym podkradaniem.'},
    przecena:{name:'Przecena',description:'Oddaj jeden zbędny składnik za wybrany brakujący.'},
    gaz:{name:'Brak gazu',description:'Rywal zbiera tylko do spiżarni aż do odwiedzin specjalisty.'},
    zabierz:{name:'Zabierz składnik',description:'Zabierz wybrany zebrany składnik z przepisu rywala.'},
    przesolona:{name:'Przesolona potrawa',description:'Dodaj rywalowi dodatkową sól. Musi użyć Neutralizatora.'},
    neutralizator:{name:'Neutralizator',description:'Usuń dodatkową sól ze swojego przepisu.'},
    specjalista:{name:'Odwiedziny specjalisty',description:'Przywróć gaz i dołóż zgromadzone składniki do przepisu.'}
  };
  const GOAL=2, MARKET=8, SPECIAL_DRAW_CHANCE=0.20;
  function shuffle(arr) {
    for(let i=arr.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];}
    return arr;
  }
  function player(g,id){return g.players.find(p=>p.id===id);}
  function current(g){return g.players[g.turnIndex];}
  function missing(p){return p.active ? recipes[p.active].ingredients.filter(i=>!p.collected.includes(i)) : [];}
  function ready(p){return !!p?.active && !p.oversalted && !p.gasBlocked && missing(p).length===0;}
  function log(g,message){g.log.unshift(message);g.log=g.log.slice(0,40);}
  function draw(g){if(!g.deck.length && g.discard.length)g.deck=shuffle(g.discard.splice(0));return g.deck.pop()||null;}
  function refill(g){while(g.market.length<MARKET){const item=draw(g);if(!item)break;g.market.push(item);}}
  function canRefreshMarket(g){return g.deck.length+g.discard.length>0;}
  function canShuffleMarket(g,p){return !!p&&!p.marketShuffleUsed&&canRefreshMarket(g);}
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
  function specialAvailable(g){return g.specialDeck.length+g.specialDiscard.length>0;}
  function addSpecial(g,p){
    if(!g.specialDeck.length && g.specialDiscard.length)g.specialDeck=shuffle(g.specialDiscard.splice(0));
    const s=g.specialDeck.pop();
    if(s)p.specials.push(s);
    return s||null;
  }
  function randomSpecials(g,p){
    const count=1+Math.floor(Math.random()*3);let gained=0;
    for(let i=0;i<count;i++)if(addSpecial(g,p))gained++;else break;
    return gained;
  }
  function canDraw(g){return g.deck.length+g.discard.length>0||specialAvailable(g);}
  function blindDraw(g,p){
    if(specialAvailable(g)&&(g.deck.length+g.discard.length===0||Math.random()<SPECIAL_DRAW_CHANCE)){
      const key=addSpecial(g,p);
      if(key){log(g,p.nick+' dobrał(a) kartę specjalną.');return true;}
    }
    const item=draw(g);
    if(!item)return false;
    gain(p,item);log(g,p.nick+' dobrał(a) składnik.');return true;
  }
  function gain(p,item){
    if(!item)return;
    if(!p.gasBlocked&&missing(p).includes(item))p.collected.push(item);
    else p.hand.push(item);
  }
  function applyPantry(p){
    const hand=p.hand.splice(0);hand.forEach(i=>gain(p,i));
  }
  function assign(p,id){
    p.active=id||null;p.collected=[];p.oversalted=false;p.supplierUsed=false;
    applyPantry(p);
  }
  function releaseOffers(g,id,reason){
    const removed=g.offers.filter(o=>o.from===id);
    g.offers=g.offers.filter(o=>o.from!==id);
    for(const o of removed){const p=player(g,o.from);gain(p,o.offer);if(reason)log(g,p.nick+' — '+reason+': '+o.offer+'.');}
  }
  function finishGame(g){
    for(const p of g.players)releaseOffers(g,p.id);
    g.phase='finished';
    const max=Math.max(...g.players.map(p=>p.points));
    g.winners=g.players.filter(p=>p.points===max).map(p=>p.id);
    g.actions=0;
    log(g,'Koniec rozgrywki. '+g.players.filter(p=>g.winners.includes(p.id)).map(p=>p.nick).join(', ')+' — '+max+' gotowe dania.');
  }
  function nextTurn(g){
    if(g.phase!=='play')return;
    if(g.turnIndex===g.players.length-1 && g.endAfterRound){finishGame(g);return;}
    g.turnIndex=(g.turnIndex+1)%g.players.length;
    if(g.turnIndex===0)g.round++;
    g.turnNumber++;
    const p=current(g);
    releaseOffers(g,p.id,'wygasła oferta');
    g.actions=2;g.specialUsed=false;g.tradeUsed=false;
    log(g,'Tura: '+p.nick);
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
    const g={version:4,seq:0,phase:'choose',players:shuffle(seats.map(s=>({id:s.id,nick:s.nick,bot:s.bot===true,hand:[],collected:[],active:null,options:[],points:0,cooked:[],specials:[],gasBlocked:false,oversalted:false,marketShuffleUsed:false,supplierUsed:false}))),deck:shuffle(Object.entries(frequency).flatMap(([name,n])=>Array(Math.max(2,n)).fill(name))),discard:[],market:[],dishDeck:shuffle(KUCHNJA_RECIPES.map(r=>r.id)),specialDeck:shuffle(Object.keys(specials).filter(k=>!['neutralizator','specjalista'].includes(k)).flatMap(k=>[k,k])),specialDiscard:[],turnIndex:0,round:0,turnNumber:0,actions:0,specialUsed:false,tradeUsed:false,offers:[],neutralizerStock:2,endAfterRound:false,winners:[],log:[]};
    for(const p of g.players){
      for(let i=0;i<5;i++){const item=draw(g);if(item)p.hand.push(item);}
      p.options=[g.dishDeck.pop(),g.dishDeck.pop()];
      randomSpecials(g,p);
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
    if(!ready(p))return p.gasBlocked?'Brak gazu. Potrzebne odwiedziny specjalisty.':p.oversalted?'Potrawa jest przesolona. Użyj Neutralizatora.':'Brakuje składników.';
    releaseOffers(g,p.id,'oferta wycofana po gotowaniu');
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
    const bonus=randomSpecials(g,p);if(bonus)log(g,p.nick+' otrzymał(a) '+bonus+' kart specjalnych za danie.');
    if(g.actions<=0&&!ready(p))nextTurn(g);
    return null;
  }
  function canAcceptOffer(g,p,o){
    return !!p&&!!o&&p.id!==o.from&&p.points<GOAL&&p.hand.includes(o.want)&&!!p.active;
  }
  function resolveTrade(g,p,a){
    const idx=g.offers.findIndex(o=>o.id===a.offerId),o=g.offers[idx];
    if(!o)return 'Oferta nie jest już dostępna.';
    if(a.type==='cancelTrade'){
      if(o.from!==p.id)return 'Tylko wystawiający może anulować ofertę.';
      g.offers.splice(idx,1);gain(p,o.offer);log(g,p.nick+' wycofał(a) ofertę.');return null;
    }
    if(!canAcceptOffer(g,p,o))return 'Nie możesz przyjąć tej oferty.';
    const from=player(g,o.from);
    if(!from||!from.active)return 'Wymiana nie jest już dostępna.';
    p.hand.splice(p.hand.indexOf(o.want),1);g.offers.splice(idx,1);
    gain(from,o.want);gain(p,o.offer);
    log(g,p.nick+' przyjął(a) ofertę '+from.nick+': '+o.want+' za '+o.offer+'.');
    return null;
  }
  function canBuyNeutralizer(g,p){
    return !!p&&!p.supplierUsed&&p.oversalted&&!p.specials.includes('neutralizator')&&p.hand.length>=2&&g.neutralizerStock>0;
  }
  function canSupplier(g,p){
    return !!p&&!p.supplierUsed&&p.hand.length>=2&&(missing(p).some(i=>!p.hand.includes(i))||canBuyNeutralizer(g,p));
  }
  function canReward(g,p,key){
    if(g.phase!=='play'||!p?.active||p.points>=GOAL||p.specials.includes(key))return false;
    if(key==='neutralizator')return p.oversalted&&g.neutralizerStock>0;
    if(key==='specjalista')return p.gasBlocked;
    return false;
  }
  function grantReward(g,p,key){
    if(!canReward(g,p,key))return 'Karta nagrody nie jest teraz dostępna.';
    if(key==='neutralizator')g.neutralizerStock--;
    p.specials.push(key);
    log(g,p.nick+' otrzymał(a) kartę '+specials[key].name+' za reklamę testową.');
    return null;
  }
  function targets(g,p,key){
    return g.players.filter(q=>q.id!==p.id&&q.active&&(
      key==='kradziez'?q.hand.length>0:
      key==='gaz'?!q.gasBlocked:
      key==='zabierz'?q.collected.length>0:
      key==='przesolona'?!q.oversalted:false
    ));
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
      if(p.marketShuffleUsed)return 'Wykorzystano już przemieszanie targu w tej grze.';
      if(!refreshMarket(g))return 'Nie ma innych kart do wystawienia na targu.';
      p.marketShuffleUsed=true;
    }else if(type==='kradziez'){
      const victim=targets(g,p,type).find(q=>q.id===a.target);
      if(!victim)return 'Przeciwnik nie ma wolnych składników.';
      if(!Number.isInteger(a.index)||a.index<0||a.index>=victim.hand.length)return 'Wybierz kartę składnika ze spiżarni.';
      const guard=victim.specials.indexOf('ochrona');
      if(guard>=0){victim.specials.splice(guard,1);g.specialDiscard.push('ochrona');log(g,victim.nick+' użył(a) ochrony spiżarni.');}
      else {const item=victim.hand.splice(a.index,1)[0];gain(p,item);log(g,p.nick+' zabrał(a) '+item+' ze spiżarni '+victim.nick+'.');}
    }else if(type==='gaz'||type==='zabierz'||type==='przesolona'){
      const victim=targets(g,p,type).find(q=>q.id===a.target);
      if(!victim)return 'Nie można zagrać tej karty na wybranego gracza.';
      if(type==='gaz'){victim.gasBlocked=true;log(g,victim.nick+' nie ma gazu — składniki trafiają do spiżarni aż do naprawy.');}
      if(type==='zabierz'){
        if(!Number.isInteger(a.index)||a.index<0||a.index>=victim.collected.length)return 'Wybierz zebrany składnik z przepisu.';
        const item=victim.collected.splice(a.index,1)[0];
        gain(p,item);log(g,p.nick+' zabrał(a) '+item+' z przepisu '+victim.nick+'.');
      }
      if(type==='przesolona'){victim.oversalted=true;log(g,victim.nick+' ma dodatkową sól w przepisie. Potrzebny Neutralizator.');}
    }else if(type==='specjalista'){
      if(!p.gasBlocked)return 'Gaz działa prawidłowo.';
      p.gasBlocked=false;
      applyPantry(p);
      log(g,p.nick+' ma znów gaz. Zebrane składniki pasujące do przepisu zostały dołożone.');
    }else if(type==='neutralizator'){
      if(!p.oversalted)return 'Twoje danie nie jest przesolone.';
      p.oversalted=false;g.neutralizerStock++;
      log(g,p.nick+' usunął/usunęła dodatkową sól z przepisu.');
    }else if(type==='przecena'){
      if(!missing(p).includes(a.want))return 'Wybierz brakujący składnik.';
      const removed=removeHand(p,[a.index]);if(!removed)return 'Wybierz składnik do oddania.';
      g.discard.push(...removed);gain(p,requested(g,a.want));
    }else return 'Nieznana karta specjalna.';
    p.specials.splice(index,1);if(type!=='neutralizator'&&type!=='specjalista')g.specialDiscard.push(type);g.specialUsed=true;log(g,p.nick+' zagrał(a) '+specials[type].name+'.');
    if(type!=='pomoc'&&type!=='nowa')consume(g,p);
    return null;
  }
  function act(g,id,a){
    const p=player(g,id);
    if(!p)return 'Nie jesteś uczestnikiem rozgrywki.';
    if(!a||!a.type)return 'Nieprawidłowa akcja.';
    if(a.type==='choose')return choose(g,id,a.recipeId);
    if(g.phase!=='play')return 'Rozgrywka nie jest w toku.';
    if(a.type==='tradeAccept'||a.type==='cancelTrade'){
      const e=resolveTrade(g,p,a);if(!e)g.seq++;return e;
    }
    if(a.type==='adReward'){
      const e=grantReward(g,p,a.special);if(!e)g.seq++;return e;
    }
    if(current(g).id!==id)return 'Teraz gra inny kucharz.';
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
      if(p.marketShuffleUsed)return 'Wykorzystano już przemieszanie targu w tej grze.';
      if(!refreshMarket(g))return 'Nie ma innych kart do wystawienia na targu.';
      p.marketShuffleUsed=true;
      log(g,p.nick+' przemieszał(a) karty na targu.');consume(g,p);
    }else if(a.type==='draw'){
      if(!blindDraw(g,p))return 'Talia jest pusta.';
      consume(g,p);
    }else if(a.type==='supplier'){
      if(p.supplierUsed)return 'Dostawca 2 za 1 został już wykorzystany w tym przepisie.';
      if(!missing(p).includes(a.want)||p.hand.includes(a.want))return 'Wybierz składnik, którego nie masz.';
      if(!Array.isArray(a.indices)||a.indices.length!==2)return 'Wybierz dokładnie dwa składniki.';
      const items=removeHand(p,a.indices);
      if(!items)return 'Nieprawidłowe składniki do wymiany.';
      p.supplierUsed=true;g.discard.push(...items);gain(p,requested(g,a.want));log(g,p.nick+' zamówił(a) '+a.want+' u dostawcy.');consume(g,p);
    }else if(a.type==='buyNeutralizer'){
      if(!canBuyNeutralizer(g,p))return 'Neutralizator jest niedostępny lub brakuje dwóch zbędnych składników.';
      if(!Array.isArray(a.indices)||a.indices.length!==2)return 'Wybierz dokładnie dwa składniki.';
      const items=removeHand(p,a.indices);
      if(!items)return 'Nieprawidłowe składniki do wymiany.';
      p.supplierUsed=true;g.discard.push(...items);g.neutralizerStock--;p.specials.push('neutralizator');
      log(g,p.nick+' kupił(a) Neutralizator za dwa składniki.');consume(g,p);
    }else if(a.type==='trade'){
      if(g.tradeUsed||g.offers.some(o=>o.from===p.id))return 'Możesz wystawić tylko jedną ofertę na turę.';
      const offer=p.hand[a.index];
      if(!Number.isInteger(a.index)||!offer||!missing(p).includes(a.want)||a.want===offer)return 'Nieprawidłowa oferta wymiany.';
      p.hand.splice(a.index,1);
      g.tradeUsed=true;g.offers.push({id:'oferta-'+(g.seq+1),from:p.id,offer,want:a.want});
      log(g,p.nick+' wystawił(a) wszystkim '+offer+' za '+a.want+'.');consume(g,p);
    }else if(a.type==='special')error=special(g,p,a);
    else return 'Nieznana akcja.';
    if(!error)g.seq++;
    return error;
  }
  function botAction(g){
    if(g.phase!=='play')return null;
    const p=current(g);if(!p.bot)return null;
    if(ready(p))return {type:'cook'};
    if(g.actions<=0)return {type:'end'};
    if(p.gasBlocked){
      if(!g.specialUsed&&p.specials.includes('specjalista'))return {type:'special',special:'specjalista'};
      if(canReward(g,p,'specjalista'))return {type:'adReward',special:'specjalista'};
    }
    if(p.oversalted){
      if(!g.specialUsed&&p.specials.includes('neutralizator'))return {type:'special',special:'neutralizator'};
      if(canReward(g,p,'neutralizator'))return {type:'adReward',special:'neutralizator'};
      if(canBuyNeutralizer(g,p))return {type:'buyNeutralizer',indices:[0,1]};
    }
    const offer=g.offers.find(o=>canAcceptOffer(g,p,o)&&missing(p).includes(o.offer)&&!p.hand.includes(o.offer));
    if(offer)return {type:'tradeAccept',offerId:offer.id};
    const needs=missing(p).filter(i=>!p.hand.includes(i));
    const target=[...needs].sort((a,b)=>frequency[a]-frequency[b])[0];
    const good=g.market.map((item,i)=>needs.includes(item)?i:-1).filter(i=>i>=0);
    if(!g.specialUsed){
      if(p.specials.includes('pomoc'))return {type:'special',special:'pomoc'};
      if(p.specials.includes('promocja')&&good.length>=2)return {type:'special',special:'promocja',indices:good.slice(0,2)};
      for(const key of ['przesolona','gaz','zabierz']){
        const candidates=targets(g,p,key).sort((a,b)=>(b.points-a.points)*10+b.collected.length-a.collected.length);
        if(p.specials.includes(key)&&candidates.length){
          const q=candidates[0];
          if(key==='zabierz'){
            const i=q.collected.findIndex(item=>needs.includes(item));
            return {type:'special',special:key,target:q.id,index:i>=0?i:Math.floor(Math.random()*q.collected.length)};
          }
          return {type:'special',special:key,target:q.id};
        }
      }
      if(p.specials.includes('dostawa')&&target)return {type:'special',special:'dostawa',want:target};
      if(p.specials.includes('przecena')&&p.hand.length&&target)return {type:'special',special:'przecena',index:0,want:target};
      if(p.specials.includes('kradziez')&&targets(g,p,'kradziez').length){
        const q=targets(g,p,'kradziez').sort((a,b)=>b.hand.length-a.hand.length)[0];
        const i=q.hand.findIndex(item=>needs.includes(item));
        return {type:'special',special:'kradziez',target:q.id,index:i>=0?i:Math.floor(Math.random()*q.hand.length)};
      }
      if(p.specials.includes('nowa')&&!good.length&&canShuffleMarket(g,p))return {type:'special',special:'nowa'};
    }
    if(good.length)return {type:'market',index:good.sort((a,b)=>frequency[g.market[a]]-frequency[g.market[b]])[0]};
    if(!g.tradeUsed&&p.hand.length&&target&&g.actions>1&&!p.oversalted){
      const idx=p.hand.findIndex(item=>g.players.some(q=>q!==p&&q.active&&q.hand.includes(target)&&missing(q).includes(item)));
      if(idx>=0)return {type:'trade',index:idx,want:target};
    }
    if(!p.supplierUsed&&p.hand.length>=2&&target)return {type:'supplier',indices:[0,1],want:target};
    if(g.actions===2&&g.market.length>=4&&canShuffleMarket(g,p)&&Math.random()<0.3)return {type:'shuffleMarket'};
    if(canDraw(g))return {type:'draw'};
    if(g.market.length)return {type:'market',index:0};
    return {type:'end'};
  }
  return {recipes,frequency,specials,GOAL,newGame,act,current,player,missing,ready,botAction,canRefreshMarket,canShuffleMarket,canDraw,canAcceptOffer,canBuyNeutralizer,canSupplier,canReward,targets};
})();
