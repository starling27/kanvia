variable "region" {
  type        = string
  description = "Región de origen de la cuenta, con capacidad Always Free verificada."
}
variable "compartment_id" {
  type        = string
  description = "OCID del compartimento destinado a Kanvia."
}
variable "admin_cidr" {
  type        = string
  description = "IP pública del administrador con /32. Actualizar al cambiar de red."
  validation {
    condition     = can(cidrhost(var.admin_cidr, 0)) && endswith(var.admin_cidr, "/32")
    error_message = "Use una IPv4 individual con /32 para SSH, no 0.0.0.0/0."
  }
}
variable "ssh_public_key_file" {
  type        = string
  description = "Ruta a la clave SSH pública .pub. Nunca indicar la clave privada."
  validation {
    condition     = endswith(var.ssh_public_key_file, ".pub")
    error_message = "La clave de aprovisionamiento debe ser la pública .pub."
  }
}
variable "availability_domain_index" {
  type        = number
  default     = 0
  description = "Índice del dominio de disponibilidad con capacidad gratuita."
  validation {
    condition     = var.availability_domain_index >= 0 && var.availability_domain_index <= 2 && floor(var.availability_domain_index) == var.availability_domain_index
    error_message = "Índice permitido: 0, 1 o 2 según la región."
  }
}
