# XVS-TASK

A simple, centralized task manager for organizing personal work and managing tasks across client businesses. XVS-TASK keeps projects, priorities, deadlines, and progress in one place, with progress tracked automatically as tasks move through their statuses.

## Features

- **Multi-business workspaces** to keep personal and client tasks organized
- **Task management** with statuses, priorities, deadlines, categories, and assignments
- **Automatic progress tracking** with a clear overview of activity and completion
- **Team access** with controlled permissions
- **File attachments** for task-related images and documents
- **Notifications** through WhatsApp and email

## Tech Stack

- **Frontend:** React, Vite
- **Backend:** Express
- **Database:** Neon (PostgreSQL)
- **Authentication:** Firebase
- **Media Storage:** Cloudinary
- **Email Notifications:** Resend
- **WhatsApp Notifications:** Baileys-based worker. Paused since 2026-12-10: its GitHub Actions workflows are disabled, so WhatsApp messages are not sent.
- **Scheduled checks:** `.github/workflows/xvstask-daily-wakeup.yml` wakes the app every 6 hours so the deadline reminder emails and "Task delayed" notices still go out
- **Hosting:** Render

## Infrastructure

[![React](https://img.shields.io/badge/Frontend-React-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Build-Vite-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Express](https://img.shields.io/badge/Backend-Express-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Render](https://img.shields.io/badge/Hosted%20on-Render-46E3B7?logo=render&logoColor=white)](https://render.com/)
[![Neon](https://img.shields.io/badge/Database-Neon-00E599?logo=neon&logoColor=white)](https://neon.tech/)
[![Firebase](https://img.shields.io/badge/Auth-Firebase-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Cloudinary](https://img.shields.io/badge/Media-Cloudinary-3448C5?logo=cloudinary&logoColor=white)](https://cloudinary.com/)
[![Resend](https://img.shields.io/badge/Email-Resend-000000?logo=resend&logoColor=white)](https://resend.com/)
[![GitHub Actions](https://img.shields.io/badge/Worker-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](https://github.com/features/actions)
