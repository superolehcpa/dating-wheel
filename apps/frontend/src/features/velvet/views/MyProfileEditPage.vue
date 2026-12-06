<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { api } from '@/lib/api'
import { useVelvetStore, type OwnerVelvetProfile } from '../stores/velvetStore'

const store = useVelvetStore()
const uploadInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const saving = ref(false)
const editField = ref<string | null>(null)

const form = reactive({
  publicName: '',
  birthday: '',
  gender: 'male',
  country: '',
  cityName: '',
  bodyType: '',
  relationship: 'single',
  work: '',
  englishLevel: '',
  languagesText: '',
  traitsText: '',
  hobbiesText: '',
  lookingFor: '',
  prefAgeMin: 18,
  prefAgeMax: 100,
  personalityType: '',
  bio: '',
})

function syncForm(p: OwnerVelvetProfile) {
  form.publicName = p.publicName
  form.birthday = p.birthday ?? ''
  form.gender = p.gender
  form.country = p.country
  form.cityName = p.cityName
  form.bodyType = p.bodyType
  form.relationship = p.relationship
  form.work = p.occupation
  form.englishLevel = p.englishLevel
  form.languagesText = p.otherLanguages.join(', ')
  form.traitsText = p.traits.join(', ')
  form.hobbiesText = p.hobbies.join(', ')
  form.lookingFor = p.lookingFor
  form.prefAgeMin = p.agePrefMin
  form.prefAgeMax = p.agePrefMax
  form.personalityType = p.personalityType
  form.bio = p.bio
}

async function saveProfile() {
  saving.value = true
  try {
    const splitCsv = (v: string) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

    const { data } = await api.patch<{ success: boolean; profile: OwnerVelvetProfile }>('/finder/me', {
      publicName: form.publicName,
      birthday: form.birthday || undefined,
      gender: form.gender,
      country: form.country,
      cityName: form.cityName,
      bodyType: form.bodyType,
      relationship: form.relationship,
      work: form.work,
      englishLevel: form.englishLevel,
      languages: splitCsv(form.languagesText),
      traits: splitCsv(form.traitsText),
      hobbies: splitCsv(form.hobbiesText),
      lookingFor: form.lookingFor,
      prefAgeMin: Number(form.prefAgeMin),
      prefAgeMax: Number(form.prefAgeMax),
      personalityType: form.personalityType,
      bio: form.bio,
    })
    if (data.success) {
      store.me = data.profile
      syncForm(data.profile)
      editField.value = null
    }
  } finally {
    saving.value = false
  }
}

async function uploadPhoto(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const fd = new FormData()
    fd.append('captionText', '')
    fd.append('file', file)
    const { data } = await api.post<{ success: boolean; image: { id: string } }>('/image', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    if (data.success && data.image?.id) {
      await api.post('/image/me/attach', { imageId: data.image.id, isRestricted: false })
      await store.loadMe()
    }
  } finally {
    uploading.value = false
    input.value = ''
  }
}

async function removePhoto(imageId: string) {
  await api.delete(`/image/${imageId}`)
  await store.loadMe()
}

onMounted(async () => {
  await store.loadMe()
  if (store.me) syncForm(store.me)
})
</script>

<template>
  <div v-if="store.me" class="vd-card vd-edit-page">
    <div class="vd-edit-top">
      <RouterLink :to="`/user/${store.me.id}`" class="vd-btn-outline">
        👁️ Preview
      </RouterLink>
    </div>

    <div class="vd-edit-grid">
      <!-- Left Photos Column -->
      <div class="vd-edit-left">
        <div class="vd-edit-hero-photo">
          <img
            v-if="store.me.primaryPhotoUrl"
            :src="store.me.primaryPhotoUrl"
            :alt="store.me.publicName"
          />
          <svg v-else width="80" height="80" viewBox="0 0 24 24" fill="#d1d5db">
            <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4.42 0-8 2-8 4.5V20h16v-1.5c0-2.5-3.58-4.5-8-4.5Z" />
          </svg>
        </div>

        <div class="vd-section-head">Public photos</div>

        <div class="vd-gallery-edit-grid">
          <button
            type="button"
            class="vd-upload-tile"
            :disabled="uploading"
            @click="uploadInput?.click()"
          >
            <span>{{ uploading ? '...' : '📷' }}</span>
          </button>
          <div v-for="ph in store.me.photos" :key="ph.id" class="vd-photo-tile">
            <img :src="ph.card || ph.thumb" alt="Uploaded" />
            <button type="button" class="vd-photo-del" title="Remove" @click="removePhoto(ph.id)">×</button>
          </div>
        </div>
        <input ref="uploadInput" type="file" accept="image/*" class="d-none" @change="uploadPhoto" />
      </div>

      <!-- Right Sections Column -->
      <div class="vd-edit-right">
        <div class="vd-section-head">Primary information</div>
        <div class="vd-info-row">
          <div>
            <strong>{{ store.me.publicName }}, {{ store.me.age }}</strong>
            <div class="vd-muted-line">
              {{ [store.me.cityName, store.me.country].filter(Boolean).join(', ') || 'Add your city and country' }}
            </div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'primary'">Edit</button>
        </div>

        <div class="vd-section-head">About me</div>
        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">🏋️ Body type</div>
            <div class="vd-muted-line">{{ store.me.bodyType || 'Your body type' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'about'">
            {{ store.me.bodyType ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">👥 Relationship</div>
            <div class="vd-muted-line">{{ store.me.relationship !== 'unspecified' ? store.me.relationship : 'Your relationship' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'about'">
            {{ store.me.relationship !== 'unspecified' ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">💼 Occupation</div>
            <div class="vd-muted-line">{{ store.me.occupation || 'Your occupation' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'about'">
            {{ store.me.occupation ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">🎓 English level</div>
            <div class="vd-muted-line">{{ store.me.englishLevel || 'Your english level' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'about'">
            {{ store.me.englishLevel ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">文 Other languages</div>
            <div class="vd-muted-line">{{ store.me.otherLanguages.join(', ') || 'Your other languages' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'about'">
            {{ store.me.otherLanguages.length ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-section-head">Traits &amp; Interests</div>
        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">Traits</div>
            <div class="vd-muted-line">{{ store.me.traits.join(', ') || 'Your traits' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'traits'">
            {{ store.me.traits.length ? 'Edit' : 'Add' }}
          </button>
        </div>
        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">Hobbies</div>
            <div class="vd-muted-line">{{ store.me.hobbies.join(', ') || 'Your hobbies' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'traits'">
            {{ store.me.hobbies.length ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-section-head">I am looking for...</div>
        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">My goals</div>
            <div class="vd-muted-line">{{ store.me.lookingFor || 'Your goals' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'looking'">
            {{ store.me.lookingFor ? 'Edit' : 'Add' }}
          </button>
        </div>
        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">Partner's age range</div>
            <div class="vd-muted-line">{{ store.me.agePrefMin }} - {{ store.me.agePrefMax }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'looking'">Edit</button>
        </div>
        <div class="vd-info-row">
          <div>
            <div class="vd-row-title">Partner's personality type</div>
            <div class="vd-muted-line">{{ store.me.personalityType || 'Personality type of your partner' }}</div>
          </div>
          <button type="button" class="vd-orange-action" @click="editField = 'looking'">
            {{ store.me.personalityType ? 'Edit' : 'Add' }}
          </button>
        </div>

        <div class="vd-section-head">Some words about you</div>
        <div class="vd-info-row">
          <div class="vd-muted-line">{{ store.me.bio || 'Write a few words about yourself' }}</div>
          <button type="button" class="vd-orange-action" @click="editField = 'bio'">
            {{ store.me.bio ? 'Edit' : 'Add' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Edit Modal -->
    <div v-if="editField" class="vd-modal-backdrop" @click.self="editField = null">
      <div class="vd-modal-card">
        <button type="button" class="vd-modal-close" @click="editField = null">×</button>
        <h3>Edit Profile</h3>

        <form class="vd-edit-form" @submit.prevent="saveProfile">
          <template v-if="editField === 'primary'">
            <label>Name <input v-model="form.publicName" class="vd-input" required /></label>
            <label>Birthday <input v-model="form.birthday" type="date" class="vd-input" /></label>
            <label>
              Gender
              <select v-model="form.gender" class="vd-input">
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="non_binary">Non-binary</option>
              </select>
            </label>
            <label>Country <input v-model="form.country" class="vd-input" placeholder="e.g. Germany" /></label>
            <label>City <input v-model="form.cityName" class="vd-input" placeholder="e.g. Berlin" /></label>
          </template>

          <template v-if="editField === 'about'">
            <label>Body type <input v-model="form.bodyType" class="vd-input" placeholder="Slim, Athletic, Curvy..." /></label>
            <label>
              Relationship
              <select v-model="form.relationship" class="vd-input">
                <option value="single">Single</option>
                <option value="in_relationship">In relationship</option>
                <option value="divorced">Divorced</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>Occupation <input v-model="form.work" class="vd-input" placeholder="Architect, Designer..." /></label>
            <label>English level <input v-model="form.englishLevel" class="vd-input" placeholder="Fluent, Native..." /></label>
            <label>Other languages (comma-separated) <input v-model="form.languagesText" class="vd-input" placeholder="en, de" /></label>
          </template>

          <template v-if="editField === 'traits'">
            <label>Traits (comma-separated) <input v-model="form.traitsText" class="vd-input" placeholder="Kind, Cheerful, Confident" /></label>
            <label>Hobbies (comma-separated) <input v-model="form.hobbiesText" class="vd-input" placeholder="Cooking, Traveling, Reading" /></label>
          </template>

          <template v-if="editField === 'looking'">
            <label>My goals <input v-model="form.lookingFor" class="vd-input" placeholder="Serious relationship" /></label>
            <div class="d-flex gap-2">
              <label class="flex-fill">Min Age <input v-model.number="form.prefAgeMin" type="number" min="18" max="100" class="vd-input" /></label>
              <label class="flex-fill">Max Age <input v-model.number="form.prefAgeMax" type="number" min="18" max="100" class="vd-input" /></label>
            </div>
            <label>Personality type <input v-model="form.personalityType" class="vd-input" placeholder="Socialite, Romantic..." /></label>
          </template>

          <template v-if="editField === 'bio'">
            <label>About you <textarea v-model="form.bio" rows="5" class="vd-input" /></label>
          </template>

          <div class="d-flex gap-2 justify-content-end mt-2">
            <button type="button" class="vd-btn-ghost" @click="editField = null">Cancel</button>
            <button type="submit" class="vd-btn-orange" :disabled="saving">
              {{ saving ? 'Saving...' : 'Save' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-edit-page {
  padding: 22px 24px 32px;
}

.vd-edit-top {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 16px;
}

.vd-edit-grid {
  display: grid;
  grid-template-columns: 270px 1fr;
  gap: 28px;
}

@media (max-width: 780px) {
  .vd-edit-grid {
    grid-template-columns: 1fr;
  }
}

.vd-edit-hero-photo {
  aspect-ratio: 1 / 1.05;
  background: #fafafa;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  margin-bottom: 18px;
}

.vd-edit-hero-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vd-section-head {
  background: #f5f5f7;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 700;
  color: #1c1d21;
  margin-bottom: 10px;
}

.vd-gallery-edit-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.vd-upload-tile {
  aspect-ratio: 1 / 1.1;
  border: 1.5px dashed #f4a479;
  background: #fff5ee;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  cursor: pointer;
}

.vd-photo-tile {
  position: relative;
  aspect-ratio: 1 / 1.1;
  border-radius: 10px;
  overflow: hidden;
}

.vd-photo-tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vd-photo-del {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  line-height: 1;
  cursor: pointer;
}

.vd-info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 6px 14px;
  border-bottom: 1px solid #f2f3f6;
  margin-bottom: 8px;
}

.vd-row-title {
  font-size: 14px;
  font-weight: 600;
}

.vd-muted-line {
  font-size: 13px;
  color: #9ca3af;
  margin-top: 2px;
}

.vd-orange-action {
  background: none;
  border: none;
  color: var(--vd-orange);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.vd-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 17, 22, 0.55);
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.vd-modal-card {
  width: 100%;
  max-width: 440px;
  background: #ffffff;
  border-radius: 16px;
  padding: 24px;
  position: relative;
}

.vd-modal-close {
  position: absolute;
  top: 12px;
  right: 16px;
  background: none;
  border: none;
  font-size: 24px;
  cursor: pointer;
}

.vd-edit-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}

.vd-edit-form label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 13px;
  font-weight: 600;
}

.vd-input {
  border: 1px solid #dcdfe6;
  border-radius: 9px;
  padding: 9px 12px;
  font-size: 14px;
}
</style>
