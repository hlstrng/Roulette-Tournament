'use strict'
const $ = s=>document.querySelector(s)
const icon = k=>icons[k]
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))
const escapeText = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const key='roulette.v1:'+location.pathname
const empty=()=>({players:[],rounds:[[]],next:1})
let state=empty(),busy=false,timer,action,draft='',fresh=[]
try{state=JSON.parse(localStorage.getItem(key))||state}catch{}
const player=id=>state.players.find(p=>p.id===id)
const first=()=>state.rounds[0]
const assigned=()=>first().flatMap(m=>m.ids)
const pending=()=>{const used=new Set(assigned());return state.players.filter(p=>!used.has(p.id))}
const closed=()=>first().length>0&&first().every(m=>m.win)
const ready=()=>assigned().length>=2&&(!pending().length||first().some(m=>m.win||m.score.some(Boolean))||state.started)
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
function toast(s){
 clearTimeout(timer)
 $('#toast').textContent=s
 timer=setTimeout(()=>$('#toast').textContent='',2500)
}
function modal(title,message,callback,value=null,label='Подтвердить'){
 $('#title').textContent=title
 $('#question').textContent=message
 $('textarea').hidden=value===null
 $('textarea').value=value||''
 $('#ok').textContent=label
 action=callback
 $('dialog').showModal()
 if(value!==null)$('textarea').focus()
}
$('#cancel').onclick=()=>$('dialog').close()
$('#form').onsubmit=e=>{
 e.preventDefault()
 $('dialog').close()
 action($('textarea').value.trim())
}
function match(ids){return {ids,bo:3,score:[0,0],win:null}}
function distribute(ids){
 for(const id of ids){
  const gap=first().find(m=>m.ids.length===1)
  if(gap)gap.ids.push(id)
  else first().push(match([id]))
 }
}
const shuffled=()=>state.mode==='shuffle'
const needsChoice=()=>ready()&&!pending().length&&!state.mode&&!Number.isInteger(Math.log2(assigned().length))
const sameIds=(a,b)=>a.length===b.length&&a.every((id,i)=>id===b[i])
const technical=m=>m.ids.length===1||Boolean(m.withdrawn)
const playable=m=>m.ids.length===2&&m.ids.every(Boolean)&&!m.win
function drawNext(winners,rounds,keep){
 const pool=winners.filter(id=>!keep.some(m=>m.ids.includes(id)))
 let bye
 if(pool.length%2){
  const count=new Map()
  for(const m of rounds.flat())if(technical(m)&&m.win)count.set(m.win,(count.get(m.win)||0)+1)
  const min=Math.min(...pool.map(id=>count.get(id)||0))
  const candidates=pool.filter(id=>(count.get(id)||0)===min)
  const recent=new Set(rounds.at(-1).filter(technical).map(m=>m.win))
  const alternatives=candidates.filter(id=>!recent.has(id))
  const eligible=alternatives.length?alternatives:candidates
  const id=eligible[randomIndex(eligible.length)]
  bye=match(pool.splice(pool.indexOf(id),1))
 }
 for(let i=pool.length-1;i>0;i--){
  const j=randomIndex(i+1)
  ;[pool[i],pool[j]]=[pool[j],pool[i]]
 }
 const next=keep.slice()
 for(let i=0;i<pool.length;i+=2)next.push(match(pool.slice(i,i+2)))
 if(bye)next.splice(randomIndex(next.length+1),0,bye)
 return next
}
// Rebuild adjacent slots from confirmed winners. Shuffled draws are stored once.
function syncRounds(){
 const old=state.rounds
 if(!state.mode&&old.length>1&&!state.version)state.mode='shuffle'
 state.version=2
 const rounds=[first()]
 state.rounds=rounds
 if(!ready())return
 if(needsChoice()){state.rounds=old;return}
 for(let r=0;;r++){
  const round=rounds[r]
  const finished=round.every(m=>m.ids.length===1||m.win)
  for(const m of round)if(m.ids.length===1)m.win=finished?m.ids[0]:null
  if(round.length===1)break
  const previous=old[r+1]||[]
  const winners=round.map(m=>m.win)
  if(shuffled()){
   const keep=previous.filter(m=>m.ids.length===2&&m.ids.every(id=>id&&winners.includes(id))&&(m.win||m.score.some(Boolean)||m.bo!==3))
   if(!finished){
    if(keep.length)rounds.push(keep)
    break
   }
   const prior=previous.flatMap(m=>m.ids)
   const saved=prior.length===winners.length&&winners.every(id=>prior.includes(id))
   rounds.push(saved?previous:drawNext(winners,rounds,keep))
  }else{
   const next=[]
   for(let i=0;i<winners.length;i+=2){
    const ids=winners.slice(i,i+2)
    const existing=ids.every(Boolean)&&previous.find(m=>sameIds(m.ids,ids))
    next.push(existing||match(ids))
   }
   rounds.push(next)
  }
 }
}
function chooseMode(){
 if(!needsChoice()||$('dialog[open]'))return
 $('#modes').showModal()
}
$('#modes').oncancel=e=>e.preventDefault()
$('#modes').onclick=e=>{
 const mode=e.target.closest('[data-mode]')?.dataset.mode
 if(!mode)return
 state.mode=mode
 $('#modes').close()
 // The last roulette pick is already uniform. Vary the position of that match too.
 const gap=first().findIndex(m=>m.ids.length===1)
 if(shuffled()&&gap>=0&&!first().some(m=>m.win||m.score.some(Boolean))){
  const [solo]=first().splice(gap,1)
  first().splice(randomIndex(first().length+1),0,solo)
 }
 render()
}
function add(text){
 if(closed()||busy)return
 const names=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 if(!names.length)return
 for(const name of names)state.players.push({id:state.next++,name:name.slice(0,48),note:''})
 draft=''
 render()
 $('#players').scrollTop=$('#players').scrollHeight
 $('#nick')?.focus({preventScroll:true})
}
$('#bulk').onclick=()=>modal('Добавить участников','Каждый ник с новой строки.',add,'','Добавить')
$('#reset').onclick=()=>modal('Сбросить турнир?','Список участников, пары и все результаты будут удалены.',()=>{
 state=empty();draft='';render();window.scrollTo(0,0)
},null,'Сбросить')
function remove(id,unpair){
 const current=first().find(m=>m.ids.includes(id))
 if(current){
  if(current.win||current.score.some(Boolean)||closed())return toast('Матч уже начался')
  const ids=first().filter(m=>!m.win&&!m.score.some(Boolean)).flatMap(m=>m.ids).filter(x=>x!==id)
  const updated=[]
  for(const m of first()){
   if(m.win||m.score.some(Boolean))updated.push(m)
   else if(ids.length)updated.push({...m,ids:ids.splice(0,2)})
  }
  if(updated.every(m=>m.win||m.ids.length===1)&&updated.some(m=>m.win)){
   return toast('Нельзя убрать последнюю пару после начала турнира')
  }
  state.rounds[0]=updated
  if(assigned().length<2)state.started=false
 }
 if(!unpair)state.players=state.players.filter(p=>p.id!==id)
 render()
}
function control(cmd,name,title,cls=''){
 return '<button data-cmd="'+cmd+'" title="'+title+'" aria-label="'+title+'" class="'+cls+'">'+icon(name)+'</button>'
}
function row(id,side,tail='',canWithdraw=false){
 const p=player(id)
 if(!p)return '<div class="row empty"><span class="num">—</span><span class="placeholder">Свободно</span></div>'
 const m=first().find(m=>m.ids.includes(id))
 const canRemove=side!=='tree'&&(!m||(!closed()&&!m.win&&!m.score.some(Boolean)))
 const note=escapeText(p.note||'Комментарий')
 return '<div class="row '+(m?'assigned ':'')+(fresh.includes(id)?'fresh ':'')+'" data-id="'+id+'"><span class="num">'+p.id+'</span><span class="name" title="'+escapeText(p.name)+'">'+escapeText(p.name)+'</span>'+
 control('note','MessageSquareMore',note,p.note?'mark':'')+
 (canWithdraw?control('withdraw','X','Снять игрока с матча','remove'):'')+
 (canRemove?control(side==='pairs'?'unpair':'remove','X',side==='pairs'?'Вернуть в рулетку':'Удалить','remove'):'')+tail+'</div>'
}
function render(){
 syncRounds()
 try{localStorage.setItem(key,JSON.stringify(state))}catch{toast('Браузер заблокировал сохранение')}
 $('#count').textContent=state.players.length
 $('#total').textContent=first().length
 let rows=state.players.map(p=>row(p.id,'players'))
 if(!closed())rows.push('<form class="row entry" id="entry"><span class="num">'+state.next+'</span><input id="nick" autocomplete="off" maxlength="48" placeholder="Ник игрока" aria-label="Ник игрока"><button title="Добавить игрока">'+icon('Plus')+'</button></form>')
 while(rows.length<8)rows.push('<div class="row empty"><span class="num">'+(state.next+rows.length-state.players.length)+'</span></div>')
 $('#players').innerHTML=rows.join('')
 if($('#entry')){
  $('#nick').value=draft
  $('#nick').oninput=e=>{
   draft=e.target.value
   $('#fast').disabled=$('#wheel').disabled=!pending().length&&!draft.trim()
  }
  $('#nick').onpaste=e=>{
   const text=e.clipboardData.getData('text')
   if(text.trim().includes('\n')){e.preventDefault();add(text)}
  }
  $('#entry').onsubmit=e=>{e.preventDefault();add($('#nick').value)}
 }
 $('#pairs').innerHTML=Array.from({length:Math.max(4,first().length)},(_,i)=>{
  const ids=first()[i]?.ids||[]
  return '<div class="pair"><span>'+(i+1)+'</span><div class="box">'+row(ids[0],'pairs')+row(ids[1],'pairs')+'</div></div>'
 }).join('')
 $('#bulk').disabled=closed()
 $('#jump').disabled=!ready()
 $('#fast').disabled=$('#wheel').disabled=!pending().length
 $('#tournament').hidden=!ready()
 $('.hub strong').textContent=ready()&&!pending().length?'Готово':'Крутить'
 $('.hub i').innerHTML=icon(ready()&&!pending().length?'Check':'Play')
 drawWheel(pending())
 if(ready()&&!needsChoice())bracket()
 if(needsChoice()&&!busy)chooseMode()
 fresh=[]
}
function drawWheel(list){
 const ctx=$('canvas').getContext('2d')
 const tau=Math.PI*2,n=list.length||12,step=tau/n
 ctx.save();ctx.translate(600,600)
 ctx.fillStyle='#111e32';ctx.beginPath();ctx.arc(0,0,600,0,tau);ctx.fill()
 for(let i=0;i<120;i++){
  ctx.rotate(tau/120);ctx.fillStyle=i%5?'#5c7998':'#c3e2ff'
  ctx.fillRect(565,i%5?-1:-3,i%5?12:21,i%5?2:6)
 }
 const colors=[['#2863bf','#469df8'],['#1a3866','#265288'],['#2555a1','#397ed7'],['#142f58','#20416f'],['#3776ca','#66b7ff'],['#1e4880','#3267af']]
 for(let i=0;i<n;i++){
  ctx.save();ctx.rotate(step*i)
  const gradient=ctx.createRadialGradient(0,0,115,0,0,555)
  const c=colors[i===n-1&&n%6===1?3:i%6]
  gradient.addColorStop(0,c[0]);gradient.addColorStop(1,c[1])
  ctx.fillStyle=gradient;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,548,-step/2,step/2);ctx.closePath();ctx.fill()
  ctx.strokeStyle='#b9daff55';ctx.lineWidth=2;ctx.stroke()
  if(!list.length){
   ctx.fillStyle='#d5ecff99';ctx.beginPath();ctx.arc(490,0,7,0,tau);ctx.fill()
  }
  ctx.restore()
 }
 ctx.restore()
 drawLabels(list,0)
}
function drawLabels(list,angle){
 const ctx=$('#labels').getContext('2d'),n=list.length
 ctx.clearRect(0,0,1200,1200)
 if(!n)return
 ctx.fillStyle='white'
 ctx.textBaseline='middle'
 ctx.textAlign='center'
 const size=Math.min(43,Math.floor(1760/n))
 ctx.font='600 '+Math.max(10,size)+'px Inter, Segoe UI, sans-serif'
 for(let i=0;i<n;i++){
  const theta=angle+2*Math.PI*i/n
  ctx.save()
  ctx.translate(600+357*Math.cos(theta),600+357*Math.sin(theta))
  ctx.rotate(Math.atan2(Math.sin(theta),Math.cos(theta))+(Math.cos(theta)<0?Math.PI:0))
  const name=list[i].name
  if(size>=10)ctx.fillText(n>65?String(list[i].id):name.length>16?name.slice(0,15)+'…':name,0,0,316)
  ctx.restore()
 }
}
function randomIndex(n){
 const limit=Math.floor(2**32/n)*n
 let x
 do{x=crypto.getRandomValues(new Uint32Array(1))[0]}while(x>=limit)
 return x%n
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function jump(){
 $('#tournament').scrollIntoView({behavior:reduced()?'instant':'smooth'})
}
$('#jump').onclick=()=>{jump();chooseMode()}
$('#back').onclick=()=>window.scrollTo({top:0,behavior:reduced()?'instant':'smooth'})
async function spin(all){
 if(busy)return
 if(draft.trim()){add(draft);$('#nick')?.blur()}
 const list=pending()
 if(!list.length)return
 busy=true
 $('main').inert=true
 const index=randomIndex(list.length)
 const sectorAngle=360/list.length
 // Stop inside the selected sector with a margin on both edges.
 const offset=(randomIndex(1001)/1000-.5)*.84*sectorAngle
 const angle=360*(all?3:5)-index*sectorAngle+offset
 const anim=$('canvas').animate([{transform:'rotate(0deg)'},{transform:'rotate('+angle+'deg)'}],{duration:reduced()?1:all?2500:6200,easing:'cubic-bezier(.15,.64,.12,1)',fill:'forwards'})
 let frame
 function tick(){
  const progress=anim.effect.getComputedTiming().progress||0
  drawLabels(list,angle*Math.PI/180*progress)
  frame=requestAnimationFrame(tick)
 }
 tick()
 await anim.finished
 cancelAnimationFrame(frame)
 drawLabels(list,angle*Math.PI/180)
 const selected=[list.splice(index,1)[0]]
 if(all)while(list.length)selected.push(list.splice(randomIndex(list.length),1)[0])
 toast(selected.length===1?'Выпал игрок '+selected[0].name:'Распределено игроков — '+selected.length)
 await delay(reduced()?0:420)
 fresh=selected.map(p=>p.id)
 distribute(fresh)
 if(!pending().length&&assigned().length>=2)state.started=true
 anim.cancel()
 render()
 $('#pairs').scrollTop=$('#pairs').scrollHeight
 $('main').inert=false;busy=false
 if(ready()&&!pending().length){
  await delay(550)
  if(ready()&&!pending().length&&!$('dialog').open&&!draft)jump()
  chooseMode()
 }
}
$('#fast').onclick=()=>spin(true)
$('#wheel').onclick=()=>spin(false)

function bracket(){
 const rounds=state.rounds.map(round=>round.slice())
 // Preview the remaining stages without committing unknown opponents.
 if(shuffled()){
  for(let r=1;rounds[r-1].length>1;r++){
   const games=rounds[r]??=[]
   while(games.length<Math.ceil(rounds[r-1].length/2)){
    games.push({...match([null,null]),waiting:true})
   }
  }
 }
 $('#modeInfo').textContent=shuffled()?'Сетка с перемешиванием · Пары следующего раунда определятся после завершения текущего.':'Обычная сетка · Победители соседних матчей играют друг с другом.'
 let num=0
 $('#tree').innerHTML=rounds.map((round,r)=>{

  const height=158
  return '<div class="round">'+round.map((m,i)=>{
   const bye=technical(m)
   const active=playable(m)
   const heading='<div class="heading">Матч '+(++num)+(m.waiting?'<span>Жеребьёвка</span>':bye?'<span>Тех. победа</span>':'<button data-cmd="format" '+(active?'':'disabled')+'>БО'+m.bo+'</button>')+'</div>'
   const rows=[0,1].map(k=>{
    const id=m.ids[k]
    if(id&&id===m.withdrawn)return '<div class="row empty"><span class="placeholder">'+escapeText(player(id).name)+' · снят</span></div>'
    if(!id)return '<div class="row empty"><span class="placeholder">'+(m.waiting?'Ожидание жеребьёвки':bye&&k===1?'Без соперника':'Ожидание победителя')+'</span></div>'
    const score='<div class="points '+(id===m.win?'winner':'')+'">'+
     (active?control('minus'+k,'Minus','Убавить балл'):'')+
     '<strong>'+(bye?icon('Check'):m.score[k])+'</strong>'+
     (active?control('plus'+k,'Plus','Добавить балл'):id===m.win&&!bye?icon('Check'):'')+'</div>'
    return row(id,'tree',score,active)
   }).join('')
   return '<div class="match" style="height:'+height+'px" data-round="'+r+'" data-match="'+i+'">'+heading+'<div class="box" style="flex:none;width:100%">'+rows+'</div></div>'
  }).join('')+'</div>'
 }).join('')
 connect(rounds)
 const result=$('#result'),final=rounds.at(-1)[0]
 result.hidden=rounds.at(-1).length!==1||!final.win||!rounds.every(round=>round.every(m=>m.win))
 if(!result.hidden){
  const id=final.win
  const games=rounds.flat().filter(m=>m.ids.includes(id)&&!technical(m))
  const wins=games.filter(m=>m.win===id)
  const foes=wins.map(m=>escapeText(player(m.ids.find(x=>x!==id)).name))
  const byes=rounds.flat().filter(m=>m.win===id&&technical(m)).length
  result.innerHTML=icon('Trophy')+'<h3>'+escapeText(player(id).name)+'</h3>Победитель турнира<p>Выиграно матчей — '+wins.length+' из '+games.length+(byes?' · Технических побед — '+byes:'')+'</p><p>Побеждённые соперники — '+foes.join(', ')+'</p>'
 }
}
// Route each source to its actual destination, including exchanged byes.
function connect(rounds){
 const columns=$('#tree').children
 let centers=first().map((_,i)=>79+158*i)
 for(let r=0;r<rounds.length;r++){
  const col=columns[r],round=rounds[r]
  col.style.height=first().length*158+'px'
  const next=centers.filter((_,i)=>i%2===0).map((y,i)=>(y+(centers[2*i+1]??y))/2)
  round.forEach((m,i)=>{
   const el=col.children[i]
   el.style.top=(centers[i]-79)+'px'
   el.style.height='158px'
   if(r===rounds.length-1||shuffled())return
   const dy=next[Math.floor(i/2)]-centers[i]
   const edge=document.createElement('span')
   edge.className='edge'
   edge.style.setProperty('--bend','34px')
   
   edge.style.height=Math.abs(dy)+'px'
   edge.style.marginTop=Math.min(dy,0)+'px'
   if(dy<0)edge.classList.add('up')

   el.append(edge)
  })
  centers=next
 }

 if(shuffled())drawRoutes()
}

// Match by player identity: a bye can occupy any slot in the destination column.
function drawRoutes(){
 const cols=[...$('#tree').children]
 const svgNS='http://www.w3.org/2000/svg'
 for(let r=0;r<cols.length-1;r++){
  const col=cols[r],next=cols[r+1]
  const targets=new Map([...next.querySelectorAll('.row[data-id]')].map(row=>[Number(row.dataset.id),row]))
  const bounds=col.getBoundingClientRect()
  const width=next.getBoundingClientRect().left-bounds.right
  const svg=document.createElementNS(svgNS,'svg')
  svg.classList.add('routes')
  svg.setAttribute('aria-hidden','true')
  svg.style.width=width+'px'
  const center=el=>{
   const rect=el.getBoundingClientRect()
   return rect.top+rect.height/2-bounds.top
  }
  state.rounds[r]?.forEach((m,i)=>{
   const target=targets.get(m.win)
   if(!target)return
   const source=col.children[i].querySelector('.row[data-id="'+m.win+'"]')
   if(!source)return
   const y1=center(source),y2=center(target)
   const bend=width*(.2+.6*(i+1)/(state.rounds[r].length+1))
   const d='M0 '+y1+' H'+bend+' V'+y2+' H'+width
   const group=document.createElementNS(svgNS,'g')
   group.dataset.player=m.win
   for(const cls of ['outline','link']){
    const path=document.createElementNS(svgNS,'path')
    path.setAttribute('d',d)
    path.setAttribute('class',cls)
    group.append(path)
   }
   svg.append(group)
  })
  col.querySelector('.routes')?.remove()
  col.append(svg)
 }
}
window.addEventListener('resize',()=>{
 if(shuffled()&&ready()&&!needsChoice())drawRoutes()
})
$('#tree').addEventListener('pointerover',e=>{
 const id=e.target.closest('.row')?.dataset.id
 for(const route of $('#tree').querySelectorAll('.routes g')){
  const active=route.dataset.player===id
  route.classList.toggle('highlight',active)
  if(active)route.parentNode.append(route)
 }
})
$('#tree').addEventListener('pointerleave',()=>{
 for(const route of $('#tree').querySelectorAll('.highlight'))route.classList.remove('highlight')
})
function withdraw(id,r,i){
 const m=state.rounds[r]?.[i]
 if(!m||!playable(m)||!m.ids.includes(id))return
 const opponent=m.ids.find(other=>other!==id)
 if(r===0&&first().every(game=>game===m||game.win||game.ids.length===1)&&(pending().length||draft.trim())){
  return toast('Сначала распределите оставшихся игроков или удалите их из списка')
 }
 modal('Снять игрока '+player(id).name+'?','Техническая победа достанется игроку '+player(opponent).name+'.',()=>{
  m.withdrawn=id
  m.win=opponent
  render()
  if(!$('#result').hidden)jump()
 },null,'Снять игрока')
}
function score(cmd,r,i){
 if(needsChoice())return chooseMode()
 const round=state.rounds[r],m=round?.[i]
 if(!m||!playable(m))return
 const format=cmd==='format'
 const bo=format?(m.bo+2)%8:m.bo
 const points=m.score.slice()
 const k=Number(cmd.at(-1))
 if(!format)points[k]=Math.max(0,points[k]+(cmd.startsWith('plus')?1:-1))
 const winners=[0,1].filter(j=>points[j]>bo/2)
 if(winners.length>1)return toast('Для БО'+bo+' уменьшите счёт одного из игроков')
 if(!winners.length){m.score=points;m.bo=bo;render();return}
 const id=m.ids[winners[0]]
 const last=round.every(other=>other===m||other.win||other.ids.length===1)
 if(last&&r===0&&(pending().length||draft.trim())){
  toast('Сначала распределите оставшихся игроков или удалите их из списка')
  window.scrollTo({top:0,behavior:'smooth'});return
 }
 modal('Игрок '+player(id).name+' победил?','БО'+bo+' · Счёт '+points.join(' : '),()=>{
  m.score=points;m.bo=bo;m.win=id

  render()
  if(!$('#result').hidden)jump()
  else if(last&&state.rounds[r+1]){
   const box=$('#tree')
   box.scrollTo({left:(r+1)*394,behavior:reduced()?'instant':'smooth'})
   toast('Следующий раунд')
  }else if(!reduced()){
   const el=$('#tree').children[r]?.children[i]
   el?.querySelector('.box').animate([{borderColor:'#82cbff',boxShadow:'0 0 24px #409efa66'},{borderColor:'#39485e'}],650)
  }
 })
}
$('main').addEventListener('click',e=>{
 const button=e.target.closest('[data-cmd]')
 if(!button||busy)return
 const cmd=button.dataset.cmd
 const id=Number(button.closest('[data-id]')?.dataset.id)
 if(cmd==='note'){
  const p=player(id)
  modal('Комментарий',p.name,text=>{p.note=text;render()},p.note,'Сохранить')
 }else if(cmd==='unpair'||cmd==='remove')remove(id,cmd==='unpair')
 else {
  const {round,match}=button.closest('.match').dataset
  if(cmd==='withdraw')withdraw(id,Number(round),Number(match))
  else score(cmd,Number(round),Number(match))
 }
})
$('main').addEventListener('dblclick',e=>{
 if(!e.target.matches('.name')||busy)return
 const p=player(Number(e.target.closest('[data-id]').dataset.id))
 const input=document.createElement('input')
 input.value=p.name;input.maxLength=48
 e.target.replaceWith(input);input.select()
 input.onblur=()=>{p.name=input.value.trim()||p.name;render()}
 input.onkeydown=ev=>{
  if(ev.key==='Escape')input.value=p.name
  if(['Enter','Escape'].includes(ev.key))input.blur()
 }
})
render()



