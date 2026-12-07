# XVS-TASK

A simple, centralized task manager for organizing personal work and managing tasks across client businesses. XVS-TASK keeps projects, priorities, deadlines, and progress in one place, with progress tracked automatically as tasks move through their statuses.

## Features

- **Multi-business workspaces** to keep personal and client tasks organized
- **Task management** with statuses, priorities, deadlines, categories, and assignments
- **Progress tracking** with an overview of task activity and completion
- **Team access** with controlled permissions
- **File attachments** for task-related images and documents
- **Automatic notifications** through WhatsApp and email

## Tech Stack

- **Frontend:** React, Vite
- **Backend:** Express
- **Database:** Neon (PostgreSQL)
- **Media Storage:** Cloudinary
- **Email Notifications:** Resend
- **WhatsApp Notifications:** Baileys-based WhatsApp worker running through GitHub Actions
- **Hosting:** Render

## Infrastructure

[![Render](https://img.shields.io/badge/Hosted%20on-Render-46E3B7?logo=render&logoColor=white)](https://render.com/)
[![Neon](https://img.shields.io/badge/Database-Neon-00E599?logo=neon&logoColor=white)](https://neon.tech/)
[![Cloudinary](https://img.shields.io/badge/Media-Cloudinary-3448C5?logo=cloudinary&logoColor=white)](https://cloudinary.com/)
[![Resend](https://img.shields.io/badge/Email-Resend-000000?logo=resend&logoColor=white)](https://resend.com/)
[![GitHub Actions](https://img.shields.io/badge/WhatsApp%20Worker-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](https://github.com/shakilxvs/gfgsdf/tree/main/whatsapp-worker)

## WhatsApp Worker

The WhatsApp worker runs in the background using GitHub Actions and handles outgoing WhatsApp notifications. It uses a linked WhatsApp session and a dedicated Neon database schema.

[**View WhatsApp Worker Setup & Documentation →**](https://github.com/shakilxvs/gfgsdf/blob/main/whatsapp-worker/README.md)
