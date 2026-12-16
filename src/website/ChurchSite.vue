<script setup lang="ts">
import { computed, ref } from 'vue'
import { href, ink, visiblePages, youtube, type Data } from './site'
const props = defineProps<{ data: Data; slug: string; image: (id: number) => string; previewing?: boolean }>()
const emit = defineEmits<{ navigate: [slug: string] }>()
const site = computed(() => props.data.site)
const single = computed(() => site.value.theme === 'Grace')
const pages = computed(() => visiblePages(props.data))
const sections = computed(() => {
  if (single.value) return pages.value
  return [pages.value.find((p) => p.slug === props.slug) || pages.value[0]]
})
const url = (slug: string) => (single.value ? '#' + slug : '/web' + (slug === 'home' ? '' : '/' + slug))
const menu = ref(false)
function go(event: MouseEvent, slug: string) {
  menu.value = false
  if (props.previewing) {
    event.preventDefault()
    emit('navigate', slug)
  }
}
const date = (day: string) =>
  new Date(day + 'T12:00:00').toLocaleDateString('en-ZA', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
const query = ref('')
const limit = ref(9)
const sermons = computed(() =>
  props.data.sermons.filter((s) =>
    [s.title, s.speaker, s.series, s.passage, s.day]
      .join(' ')
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
)
const playing = ref('')
const visit = computed(() => pages.value.find((p) => p.slug === 'visit'))
const contact = computed(() => pages.value.some((p) => p.slug === 'contact'))
</script>
<template>
  <div
    class="church"
    :class="[site.theme, { standalone: !previewing }]"
    :style="{
      '--primary': site.primary,
      '--accent': site.accent,
      '--ink': ink(site.primary),
      '--button': ink(site.accent),
      '--type': site.font === 'Theme' ? null : site.font,
    }"
  >
    <header>
      <a class="brand" :href="url('home')" @click="go($event, 'home')"
        ><img v-if="site.logo && image(site.logo)" :src="image(site.logo)" alt="" /><span
          v-else
          aria-hidden="true"
          >✝</span
        >{{ site.name }}</a
      >
      <button class="toggle" type="button" :aria-expanded="menu" @click="menu = !menu">
        {{ menu ? 'Close' : 'Menu' }}
      </button>
      <nav :class="{ open: menu }">
        <a v-for="p in pages" :key="p.slug" :href="url(p.slug)" @click="go($event, p.slug)">{{ p.label }}</a>
      </nav>
    </header>
    <main>
      <section v-for="p in sections" :id="p.slug" :key="p.slug" :class="{ hero: p.slug === 'home' }">
        <div class="intro" :class="{ photo: p.image }">
          <img
            v-if="p.image && image(p.image)"
            :src="image(p.image)"
            :alt="p.alt"
            :loading="p.slug === 'home' ? 'eager' : 'lazy'"
          />
          <div class="copy">
            <h1 v-if="p.slug === 'home' || !single">
              {{ p.heading || (p.slug === 'home' ? 'Welcome to ' + site.name : p.label) }}
            </h1>
            <h2 v-else>{{ p.heading || p.label }}</h2>
            <p v-if="p.body">{{ p.body }}</p>
            <a
              v-if="p.button && href(p.link)"
              class="cta"
              :href="href(p.link)"
              target="_blank"
              rel="noopener noreferrer"
              >{{ p.button }}</a
            >
            <a
              v-else-if="p.slug === 'home' && visit"
              class="cta"
              :href="url('visit')"
              @click="go($event, 'visit')"
              >Plan your visit →</a
            >
          </div>
        </div>
        <div v-if="(p.slug === 'visit' || p.slug === 'contact') && site.address" class="address">
          <a
            :href="'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(site.address)"
            target="_blank"
            rel="noopener noreferrer"
            >{{ site.address }} ↗</a
          >
        </div>
        <div v-if="p.slug === 'contact'" class="links">
          <a v-if="site.phone" :href="'tel:' + site.phone">{{ site.phone }}</a>
          <a v-if="site.email" :href="'mailto:' + site.email">{{ site.email }}</a>
          <a
            v-for="link in site.social.filter(href)"
            :key="link"
            :href="href(link)"
            target="_blank"
            rel="noopener noreferrer"
            >{{ link.split('/')[2] }} ↗</a
          >
        </div>
        <div v-if="p.slug === 'home' && data.services.length" class="next">
          Next service · {{ data.services[0].title }} · {{ date(data.services[0].day) }}
          {{ data.services[0].time }}
        </div>
        <div v-if="p.slug === 'visit' && data.services.length" class="cards">
          <article v-for="(e, i) in data.services" :key="i">
            <small>{{ date(e.day) }} · {{ e.time || 'All day' }}</small>
            <h3>{{ e.title }}</h3>
            <p>{{ e.details }}</p>
            <a v-if="href(e.link)" :href="href(e.link)">More information ↗</a>
          </article>
        </div>
        <template v-if="p.slug === 'events' || (!single && p.slug === 'home' && data.events.length)">
          <h2 v-if="p.slug === 'home'">Coming up</h2>
          <div class="cards">
            <article v-for="(e, i) in data.events.slice(0, p.slug === 'home' ? 3 : 30)" :key="i">
              <img v-if="e.image && image(e.image)" :src="image(e.image)" alt="" loading="lazy" />
              <small>{{ date(e.day) }} · {{ e.time || 'All day' }}</small>
              <h3>{{ e.title }}</h3>
              <p>{{ e.details }}</p>
              <a v-if="href(e.link)" :href="href(e.link)">Event details ↗</a>
            </article>
          </div>
        </template>
        <template v-if="p.slug === 'sermons' || (!single && p.slug === 'home' && data.sermons.length)">
          <h2 v-if="p.slug === 'home'">Latest sermon</h2>
          <input
            v-else-if="data.sermons.length"
            v-model="query"
            type="search"
            placeholder="Search by title, speaker, series, passage or date"
            aria-label="Search sermons"
          />
          <div class="cards">
            <article v-for="(m, i) in sermons.slice(0, p.slug === 'home' ? 1 : limit)" :key="i">
              <small>{{ [m.day ? date(m.day) : '', m.series].filter(Boolean).join(' · ') }}</small>
              <h3>{{ m.title }}</h3>
              <strong>{{ [m.speaker, m.passage].filter(Boolean).join(' · ') }}</strong>
              <p>{{ m.summary }}</p>
              <iframe
                v-if="m.video && playing === m.video && youtube(m.video)"
                :src="youtube(m.video)"
                allowfullscreen
                :title="m.title"
              ></iframe>
              <button v-else-if="youtube(m.video)" type="button" class="cta" @click="playing = m.video">
                ▶ Watch sermon
              </button>
              <a v-else-if="href(m.video)" :href="href(m.video)">Watch sermon ↗</a>
            </article>
          </div>
          <button
            v-if="p.slug === 'sermons' && sermons.length > limit"
            type="button"
            class="cta"
            @click="limit += 9"
          >
            More sermons
          </button>
          <p v-if="query && !sermons.length">No matching sermons.</p>
        </template>
      </section>
    </main>
    <footer>
      <strong>{{ site.name }}</strong
      ><a v-if="contact" :href="url('contact')" @click="go($event, 'contact')">Contact us</a
      ><small>Powered by Flocki</small>
    </footer>
  </div>
</template>
<style scoped>
.church {
  container-type: inline-size;
  --heading: Georgia, serif;
  background: #fff;
  color: #182824;
  font:
    16px/1.65 Arial,
    sans-serif;
  overflow-wrap: anywhere;
  text-align: left;
}
.standalone {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
.standalone main {
  flex: 1;
}
.standalone .hero {
  min-height: 62dvh;
}
.standalone .hero > .intro {
  min-height: 54dvh;
  display: grid;
  align-items: center;
}
.church * {
  box-sizing: border-box;
}
header,
nav,
.brand,
.links,
footer {
  display: flex;
  align-items: center;
  gap: 1.2em;
  flex-wrap: wrap;
}
header,
footer {
  padding: 1.3em 6%;
  justify-content: space-between;
}
.brand {
  font: bold 1.4em var(--type, var(--heading));
  gap: 0.5em;
  max-width: 100%;
}
.brand img {
  width: 48px;
  height: 48px;
  object-fit: contain;
}
.brand span {
  font-size: 1.5em;
}
nav {
  font-size: 0.92em;
  justify-content: center;
}
a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 5px;
}
nav a,
.brand,
.cta {
  text-decoration: none;
}
nav a:hover {
  text-decoration: underline;
}
button {
  font: inherit;
  cursor: pointer;
  color: inherit;
  background: transparent;
  border: 0;
}
.toggle {
  display: none;
}
section {
  padding: clamp(36px, 6cqw, 96px) 7%;
  scroll-margin: 1em;
}
section:nth-child(even) {
  background: #f6f6f1;
}
.hero,
footer {
  background: var(--primary);
  color: var(--ink);
}
.hero {
  padding: 0 0 2em;
}
.hero > .intro,
.hero > h2,
.hero > .cards,
.next {
  padding-inline: 7%;
}
.hero > .intro {
  padding-block: clamp(55px, 9cqw, 155px);
  position: relative;
  isolation: isolate;
}
.hero > .photo {
  color: white;
  background: #0b1b19;
}
.hero > .photo img {
  position: absolute;
  inset: 0;
  height: 100%;
  opacity: 0.38;
  z-index: -1;
}
.intro img,
article img {
  object-fit: cover;
  width: 100%;
  aspect-ratio: 1.5;
  display: block;
}
section:not(.hero) .photo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6%;
  align-items: center;
}
h1,
h2,
h3 {
  color: inherit;
  font: normal clamp(30px, 4cqw, 60px)/1.09 var(--type, var(--heading));
  letter-spacing: -0.035em;
  margin: 0 0 0.45em;
}
.hero h1 {
  font-size: clamp(40px, 6.6cqw, 108px);
  max-width: 17ch;
}
h3 {
  font-size: 1.6em;
  margin: 0.45em 0;
}
p {
  white-space: pre-line;
  max-width: 68ch;
  margin: 0.8em 0;
}
.cta {
  display: inline-block;
  padding: 0.8em 1.45em;
  background: var(--accent);
  color: var(--button);
  border-radius: 55px;
  font-weight: bold;
  margin-top: 1em;
}
.next,
.links,
.address,
.hero h2 {
  margin-top: 1.6em;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 255px), 1fr));
  gap: 1em;
  margin-top: 1.5em;
}
article {
  border: 1px solid #dae1db;
  background: white;
  color: #182824;
  padding: 1.5em;
  border-radius: 8px;
  min-width: 0;
}
article img {
  margin-bottom: 1em;
}
small {
  font:
    600 0.76em/1.6 Arial,
    sans-serif;
  letter-spacing: 0.065em;
  text-transform: uppercase;
}
iframe {
  width: 100%;
  aspect-ratio: 16/9;
  border: 0;
}
input {
  font: inherit;
  width: min(100%, 500px);
  padding: 0.8em;
  border: 1px solid #758679;
  border-radius: 6px;
}
.Foundation {
  background: #fbf8ef;
  --heading: 'Times New Roman', serif;
}
.Foundation header {
  flex-direction: column;
  border-top: 6px solid var(--accent);
}
.Foundation .intro {
  text-align: center;
}
.Foundation .copy > * {
  margin-inline: auto;
}
.Foundation .cta {
  border-radius: 0;
}
.Foundation article {
  border-radius: 0;
  border-top: 4px solid var(--accent);
}
.Gather {
  --heading: Arial, sans-serif;
}
.Gather :is(h1, h2, h3) {
  font-weight: 800;
  letter-spacing: -0.05em;
}
.Gather .hero > .photo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5%;
  align-items: center;
  background: transparent;
  color: inherit;
  padding-block: 5%;
}
.Gather .hero > .photo img {
  position: static;
  opacity: 1;
  aspect-ratio: 1;
  order: 2;
  border-radius: 50% 50% 4% 4%;
}
.Gather .cta {
  border-radius: 6px;
}
@container (max-width:740px) {
  .toggle {
    display: block;
    border: 1px solid;
    padding: 0.3em 0.8em;
    border-radius: 6px;
  }
  nav {
    display: none;
    width: 100%;
  }
  nav.open {
    display: flex;
    flex-direction: column;
  }
  .brand {
    font-size: 1.1em;
  }
  section:not(.hero) .photo,
  .Gather .hero > .photo {
    grid-template-columns: 1fr;
    gap: 1.5em;
  }
  .Gather .hero > .photo img {
    aspect-ratio: 1.6;
  }
}
</style>
