<template>
  <div class="min-h-screen flex flex-col items-center justify-center bg-gray-100 px-4 py-8">
    <div v-if="error" class="error-banner" role="alert">
      <div class="error-banner-text">
        {{ error }}
      </div>
    </div>
    <div class="logo py-3">
      <img src="@/assets/flocki_logo.jpg" alt="Flock Logo" class="w-24 h-24 rounded-full border-2" />
    </div>
    <div class="w-full max-w-md bg-white p-5 sm:p-8 rounded-lg shadow-md">
      <h2 class="text-xl sm:text-2xl font-semibold mb-4">Church Setup Wizard</h2>
      <!-- Add description of this form -->
      <div class="pb-3"><p>Please enter details for the church. This will be used throughout the  app. <br> You will be able to edit these details later on.</p></div>
      <form @submit.prevent="handleButtonClick" class="space-y-4">
        <div class="form-group">
          <label for="name" class="block font-medium">Church Name:</label>
          <input
            type="text"
            id="name"
            v-model="formData.name"
            required
            class="w-full px-3 py-2 border rounded-md focus:outline-hidden focus:border-blue-500"
          />
        </div>
        <!--label for="logo" class="block font-medium">Church Logo:</label>
          <input
            type="file"
            id="logo"
            ref="logoInput"
            accept="image/*"
          /-->
        <div class="form-group">
          <label for="website" class="block font-medium">Website:</label>
          <input
            type="url"
            id="website"
            v-model="formData.website"
            class="w-full px-3 py-2 border rounded-md focus:outline-hidden focus:border-blue-500"
          />
        </div>
        <label for="logo" class="block font-medium">Choose Logo: </label>
        <div
            class="relative border border-dashed border-gray-300 p-4 rounded-md min-h-28"
            @dragover.prevent="preventDefault"
            @drop="handleDrop">
              <input
                type="file"
                id="logo"
                ref="logoInput"
                accept="image/*"
                :disabled="isLoading"
                class="w-full h-full opacity-0 cursor-pointer"
                @change="handleFileSelect"
              />

              <p class="text-gray-400 text-center absolute inset-0 flex justify-center items-center pointer-events-none px-4">
                  Drag and drop or click to upload a logo
              </p>              
              <img
                v-if="logoPreview"
                :src="logoPreview"
                alt="Uploaded Logo"
                class="relative z-10 mx-auto mt-4 max-w-full max-h-40"/>
        </div>
        <div class="form-group">
          <label for="email" class="block font-medium">Email:</label>
          <input
            type="email"
            id="email"
            v-model="formData.email"
            class="w-full px-3 py-2 border rounded-md focus:outline-hidden focus:border-blue-500"
          />
        </div>
        <div class="form-group">
          <label for="phone" class="block font-medium">Phone Number:</label>
          <input
            type="tel"
            id="phone"
            v-model="formData.phone"
            class="w-full px-3 py-2 border rounded-md focus:outline-hidden focus:border-blue-500"
          />
        </div>
        <div class="form-group">
          <label for="description" class="block font-medium">Description:</label>
          <textarea
            id="description"
            v-model="formData.description"
            class="w-full px-3 py-2 border rounded-md focus:outline-hidden focus:border-blue-500"
          ></textarea>
        </div>
        <!-- Add more form fields for address_id, logo_image_id, etc., as needed -->

        <button type="submit" class="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 w-full" :disabled="isLoading">
          {{ isLoading ? 'Creating...' : 'Create Church' }}
        </button>
      </form>
      </div>
  </div>
</template>

<script>
import axios from 'axios';

export default {
  data() {
    return {
      formData: {
        name: '',
        website: '',
        email: '',
        phone: '',
        description: '',
        logo_image_id: null,
        // Add more fields for address_id, logo_image_id, etc.\
      },
      error: null,
      isLoading: false,
      logoPreview: null,
      file: null,
    };
  },
  methods: {
    async handleButtonClick() {
      if (this.isLoading) return;
      this.isLoading = true;
      this.error = null;
      try {
        if (this.file && this.formData.logo_image_id === null) {
          const data = new FormData();
          data.append('file', this.file);
          try {
            const response = await axios.post('/image', data);
            this.formData.logo_image_id = response.data.id;
          } catch {
            this.error = 'An error occurred while uploading the logo. Please try again.';
            return;
          }
        }
        const response = await axios.post('/church', {
          ...this.formData,
          email: this.formData.email.trim() || null,
          website: this.formData.website.trim() || null,
        });
        if (response.status === 201 || response.status === 200) {
          await this.$router.push({ name: 'dashboard' });
        } else {
          this.error = 'Failed to create church.';
        }
      } catch (error) {
        this.error = error.response?.data?.detail === 'Church has already been defined. You can only update the existing record.'
          ? 'A church has already been defined. You can only update the existing record.'
          : 'An error occurred while creating the church.';
      } finally {
        this.isLoading = false;
      }
    },

    handleFileSelect(event) {
      this.selectLogo(event.target.files[0]);
    },

    handleDrop(event) {
      event.preventDefault();
      this.selectLogo(event.dataTransfer.files[0]);
    },

    selectLogo(file) {
      if (!file || this.isLoading) return;
      if (!file.type.startsWith('image/')) {
        this.error = 'Choose an image file for the church logo.';
        return;
      }
      this.error = null;
      this.formData.logo_image_id = null;
      this.file = file;
      this.previewImage(file);
    },

    preventDefault(event) {
      event.preventDefault();
    },

    previewImage(file) {
      if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
          if (this.file === file) this.logoPreview = e.target.result;
        };
        reader.readAsDataURL(file);
      }
    },
  }
};
</script>
<style scoped>
.error-banner {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  background-color: #ac2121; /* Choose your desired background color */
  color: white; /* Choose your desired text color */
  text-align: center;
  padding: 10px; /* Adjust padding as needed */
}

.error-banner-text {
  /* Center text vertically and horizontally within the error banner */
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
}
</style>