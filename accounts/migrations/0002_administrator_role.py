from django.db import migrations


def register_administrator_group(apps, schema_editor):
    alias = schema_editor.connection.alias
    Group = apps.get_model("auth", "Group")
    Permission = apps.get_model("auth", "Permission")
    ContentType = apps.get_model("contenttypes", "ContentType")

    group, _ = Group.objects.using(alias).get_or_create(name="Администраторы")
    for model, verbose_name, actions in (
        ("booking", "заявка", ("view", "change")),
        ("room", "помещение", ("view",)),
        ("review", "отзыв", ("view",)),
    ):
        content_type, _ = ContentType.objects.using(alias).get_or_create(
            app_label="bookings", model=model
        )
        for action in actions:
            permission, _ = Permission.objects.using(alias).get_or_create(
                content_type=content_type,
                codename=f"{action}_{model}",
                defaults={"name": f"Can {action} {verbose_name}"},
            )
            group.permissions.add(permission)


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0001_initial"),
        ("auth", "0012_alter_user_first_name_max_length"),
        ("bookings", "0001_initial"),
    ]
    operations = [migrations.RunPython(register_administrator_group, migrations.RunPython.noop)]
