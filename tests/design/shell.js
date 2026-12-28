import {defaultMenu} from '/src/utils/sidebarMenu.ts'
const [page,version]=location.hash.slice(1).split('-')
const sections={Dashboard:['Workspace','Dashboard'],People:['People','All people'],Person:['People','Person profile'],Groups:['Ministries','Hospitality','Groups'],Roster:['Ministries','Hospitality','Roster'],Planner:['Services','Service planner']}
const trail=sections[page]
const menu=['Dashboard','My Tasks','My Assignments','People','Ministries','Events','Services','Attendance','Reports','Website','Settings']
const current=page==='Dashboard'?'Dashboard':trail[0]
const icon=name=>defaultMenu.find(i=>i.name===name)?.svgIcon||''
if(version==='after'){
  const shell=document.createElement('div')
  shell.className='concept'
  shell.innerHTML=`<aside><b><i>F</i> Flocki</b>${menu.map((name,i)=>
    ([0,3,9].includes(i)?'<small>'+({0:'Personal',3:'Church',9:'Administration'})[i]+'</small>':'')+
    '<div class="'+(name===current?'active':'')+'"><svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="'+icon(name)+'"/></svg>'+name+'</div>'+
    (name===current && name!=='Dashboard'?({People:['All people','Households','Groups','People flows'],Ministries:['All ministries','Hospitality','Groups','Roster','Ministry tasks'],Services:['All Services','Service templates']}[name]).map(label=>'<div class="child '+(trail.includes(label)||label==="All people"&&page==="Person"||label==="All Services"&&page==="Planner"?'here':'')+'">'+label+'</div>').join(''):'')
  ).join('')}</aside>
  <header><span class="hamb">☰</span><span class="trail">${trail.join(' <em>›</em> ')}</span>
  <span class="lookup"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>Search Flocki</span></span>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20h4"/></svg><i>AJ</i></header>`
  document.body.prepend(shell)
  document.body.classList.add('review')
}
setTimeout(()=>{
  const text=document.querySelector('#app').innerText
  if(text.includes(({Dashboard:'Naledi Smith',People:'Naledi',Person:'Naledi',Groups:'Lindiwe',Roster:'Lindiwe',Planner:'Sunday Service'})[page]) && document.documentElement.scrollWidth<=innerWidth)document.body.dataset.review='ok'
},3000)
