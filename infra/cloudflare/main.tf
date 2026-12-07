terraform {
  required_version = ">= 1.5, < 2.0"

  cloud {
    workspaces {
      name = "manzanita-studio"
    }
  }

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

variable "account_id" {
  type        = string
  description = "Cloudflare account ID."
}

variable "database_name" {
  type        = string
  description = "Name of the existing D1 database."
  default     = "manzanita-studio"
}

resource "cloudflare_d1_database" "manzanita_studio" {
  account_id = var.account_id
  name       = var.database_name

  lifecycle {
    prevent_destroy = true
  }
}
