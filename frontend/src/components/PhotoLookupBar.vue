<template>
  <section class="photo-lookup card-panel" data-testid="photo-lookup">
    <div class="lookup-text">
      <strong>按照片号打开归属更正</strong>
      <span>56 条台账中不必翻表：输入照片编号（如 P-014）直接打开该照片的归属更正页。</span>
    </div>
    <form class="lookup-form" @submit.prevent="openByPhotoNo">
      <input
        v-model="photoNo"
        class="lookup-input"
        data-testid="photo-no-input"
        placeholder="输入照片编号，如 P-014"
        aria-label="照片编号"
      />
      <button class="btn primary" type="submit" data-testid="open-by-photo-no">按照片号打开</button>
    </form>
    <p v-if="message" class="lookup-msg" :class="{ 'error-text': !ok }" data-testid="lookup-message">{{ message }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { findPhotoByPhotoNo } from '@/api/attribution-service'

const router = useRouter()
const photoNo = ref('P-014')
const message = ref('')
const ok = ref(true)

function openByPhotoNo() {
  const code = photoNo.value.trim()
  message.value = ''
  if (!code) {
    ok.value = false
    message.value = '请输入照片编号'
    return
  }
  const photo = findPhotoByPhotoNo(code)
  if (!photo) {
    ok.value = false
    message.value = `台账中查不到照片编号 ${code}，请先登记该现场照片`
    return
  }
  ok.value = true
  void router.push(`/photo/${encodeURIComponent(String(photo['照片编号'] ?? code))}`)
}
</script>

<style scoped>
.photo-lookup {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  margin: 0 0 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lookup-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.lookup-text strong {
  font-size: 14px;
  color: #163e32;
}
.lookup-text span {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}
.lookup-form {
  display: flex;
  gap: 8px;
}
.lookup-input {
  flex: 1;
  min-width: 0;
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 9px 10px;
}
.lookup-msg {
  margin: 0;
  font-size: 12px;
}
.error-text {
  color: #b42318;
}
@media (max-width: 720px) {
  .lookup-form .btn {
    white-space: nowrap;
    padding: 8px 12px;
  }
}
</style>
