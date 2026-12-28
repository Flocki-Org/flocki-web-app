import { h } from 'vue'
import {createRouter,createMemoryHistory} from 'vue-router'
import MainSidebar from '/src/views/Layout/MainSidebar.vue'
import MainTopbar from '/src/views/Layout/MainTopbar.vue'
import {provideNavigationMenu} from '/src/composables/useNavigationMenu.ts'
import {provideSidebar} from '/src/composables/useSidebar.ts'
import {axios} from '/src/axios.ts'
import {defaultMenu} from '/src/utils/sidebarMenu.ts'

export const review = location.search.includes('review')
export function withShell(root,router){
  if (!review) return root
  document.querySelector('style[data-standalone]')?.remove()
  function register(items){
  for(const item of items){
    const name=item.to?.name
    if(name&&!router.hasRoute(name))router.addRoute({name,path:'/'+name,component:root})
    if(item.subMenu) register(item.subMenu)
  }
}
register(defaultMenu)
const pinned=location.search.includes('Pinned')
axios.get=async path=>({data:path==='/church'?{id:1,name:'City Church',email:'office@example.org',address:null,logoImage:null}:path==='/navigation/pinned-ministries'?[{id:1,name:'Hospitality',overview:true,ministryType:'custom',roster:true,tasks:true,groups:[]}]:path==='/navigation/menu-order'?{sections:pinned?[{key:'ministry-1',pinned:true,links:[]}]:[]}: {count:0,items:[]}})

  return {setup(){
    provideNavigationMenu()
    provideSidebar()
    return ()=>h('div',[h(MainSidebar),h(MainTopbar),h(root)])
  }}
}
export function dashboardRouter(component){
  return createRouter({history:createMemoryHistory(),routes:['dashboard','service-plan','event','event-occurrence','service','person','song','group','reports','ministry-rosters','services','attendance','people','events','groups','my-tasks','my-assignments'].map(name=>({name,path:name==='dashboard'?'/':'/'+name,component}))})
}