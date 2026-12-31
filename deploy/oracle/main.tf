terraform {
  required_version = ">= 1.6.0"
  required_providers {
    oci = { source = "oracle/oci", version = "~> 7.0" }
  }
}

# Credenciales OCI en ~/.oci/config; nunca en archivos tfvars ni en Git.
provider "oci" {
  region = var.region
}

data "oci_identity_availability_domains" "available" {
  compartment_id = var.compartment_id
}
data "oci_core_images" "ubuntu" {
  compartment_id           = var.compartment_id
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = "VM.Standard.A1.Flex"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}
resource "oci_core_vcn" "kanvia" {
  compartment_id = var.compartment_id
  cidr_block     = "10.42.0.0/24"
  display_name   = "kanvia-vcn"
  dns_label      = "kanvia"
}
resource "oci_core_internet_gateway" "kanvia" {
  compartment_id = var.compartment_id
  vcn_id         = oci_core_vcn.kanvia.id
  display_name   = "kanvia-internet"
  enabled        = true
}
resource "oci_core_route_table" "kanvia" {
  compartment_id = var.compartment_id
  vcn_id         = oci_core_vcn.kanvia.id
  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.kanvia.id
  }
}
resource "oci_core_security_list" "kanvia" {
  compartment_id = var.compartment_id
  vcn_id         = oci_core_vcn.kanvia.id
  display_name   = "kanvia-web-ssh"
  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
  ingress_security_rules {
    protocol = "6"
    source   = var.admin_cidr
    tcp_options {
      min = 22
      max = 22
    }
  }
  dynamic "ingress_security_rules" {
    for_each = [80, 443]
    content {
      protocol = "6"
      source   = "0.0.0.0/0"
      tcp_options {
        min = ingress_security_rules.value
        max = ingress_security_rules.value
      }
    }
  }
}
resource "oci_core_subnet" "kanvia" {
  compartment_id    = var.compartment_id
  vcn_id            = oci_core_vcn.kanvia.id
  cidr_block        = "10.42.0.0/24"
  display_name      = "kanvia-public"
  dns_label         = "web"
  route_table_id    = oci_core_route_table.kanvia.id
  security_list_ids = [oci_core_security_list.kanvia.id]
}
resource "oci_core_instance" "kanvia" {
  preserve_boot_volume = true
  lifecycle {
    prevent_destroy = true
    # Una nueva imagen Ubuntu no debe reemplazar el servidor con los datos.
    ignore_changes = [source_details[0].source_id]
  }
  compartment_id      = var.compartment_id
  availability_domain = data.oci_identity_availability_domains.available.availability_domains[var.availability_domain_index].name
  display_name        = "kanvia-piloto"
  shape               = "VM.Standard.A1.Flex"
  shape_config {
    ocpus         = 2
    memory_in_gbs = 12
  }
  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu.images[0].id
    boot_volume_size_in_gbs = 50
  }
  create_vnic_details {
    subnet_id        = oci_core_subnet.kanvia.id
    assign_public_ip = true
    hostname_label   = "kanvia"
  }
  metadata = {
    ssh_authorized_keys = trimspace(file(var.ssh_public_key_file))
    user_data           = base64encode(file("${path.module}/cloud-init.yaml"))
  }
}
output "public_ip" { value = oci_core_instance.kanvia.public_ip }
output "instance_id" { value = oci_core_instance.kanvia.id }
